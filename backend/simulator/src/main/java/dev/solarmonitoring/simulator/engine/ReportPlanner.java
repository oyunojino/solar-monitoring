package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.simulator.model.ControlEffects;
import dev.solarmonitoring.simulator.model.PlantModel;
import dev.solarmonitoring.simulator.model.Telemetry;
import dev.solarmonitoring.simulator.model.Weather;
import dev.solarmonitoring.simulator.source.SimulatorSource.InjectionRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.SimPlantRow;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 시각이 된 슬롯을 RTU 보고로 바꾼다. 시뮬레이터 정지, 날씨 고정, 이상 상황 주입(SIM-001 ~ 003)을 반영한다.
 *
 * <ul>
 *   <li>정지: 정지 시각 이후 수신분은 보내지 않는다.
 *   <li>장애: 인버터 상태 fault, 출력 0
 *   <li>지연: RTU 대상이면 보고 전체, 인버터 대상이면 그 인버터 계측을 붙잡았다가 끝나는 시각에 보낸다.
 *   <li>중복: 같은 보고를 1초 뒤 한 번 더 보낸다.
 *   <li>고정 날씨는 실시간 보고에만 적용한다(바꾼 시각 이후).
 * </ul>
 */
public final class ReportPlanner {

  /** 수신 시각이 이보다 오래된 보고는 과거 채우기로 표시한다. */
  static final Duration BACKFILL_AGE = Duration.ofMinutes(10);

  private ReportPlanner() {}

  /**
   * now까지 수신 시각이 된 슬롯을 최대 maxSlots개 만들고, 보낼 보고를 돌려준다.
   *
   * @param sim 시뮬레이터 발전소 설정(없으면 실행 중, 날씨 자동)
   * @param injections 이 발전소의 주입(시작 시각순)
   */
  public static List<TelemetryReport> advance(
      PlantRuntime rt, Instant now, SimPlantRow sim, List<InjectionRow> injections, int maxSlots) {
    return advance(rt, now, sim, injections, maxSlots, ControlEffects.none());
  }

  /** 제어 효과(출력 제한, 정지, 무효전력)를 반영해 만든다. */
  public static List<TelemetryReport> advance(
      PlantRuntime rt,
      Instant now,
      SimPlantRow sim,
      List<InjectionRow> injections,
      int maxSlots,
      ControlEffects effects) {
    List<TelemetryReport> out = new ArrayList<>();
    int made = 0;
    while (made < maxSlots && !rt.cursor.plus(Telemetry.RECEIVE_DELAY).isAfter(now)) {
      Instant end = rt.cursor;
      rt.cursor = end.plus(PlantModel.INTERVAL);
      made++;
      plan(rt, end, now, sim, injections, effects).forEach(r -> schedule(rt, r, now, out));
    }
    // 붙잡아 둔 보고 중 수신 시각이 된 것
    rt.held.sort(Comparator.comparing(TelemetryReport::sentAt));
    while (!rt.held.isEmpty() && !rt.held.getFirst().sentAt().isAfter(now)) {
      out.add(rt.held.removeFirst());
    }
    return out;
  }

  private static void schedule(
      PlantRuntime rt, TelemetryReport r, Instant now, List<TelemetryReport> out) {
    if (r.sentAt().isAfter(now)) rt.held.add(r);
    else out.add(r);
  }

  /** 구간 끝이 end인 슬롯의 보고(없거나 여러 개) */
  static List<TelemetryReport> plan(
      PlantRuntime rt, Instant end, Instant now, SimPlantRow sim, List<InjectionRow> injections) {
    return plan(rt, end, now, sim, injections, ControlEffects.none());
  }

  static List<TelemetryReport> plan(
      PlantRuntime rt,
      Instant end,
      Instant now,
      SimPlantRow sim,
      List<InjectionRow> injections,
      ControlEffects effects) {
    Instant receivedAt = end.plus(Telemetry.RECEIVE_DELAY);
    if (sim != null && !sim.running() && sim.since() != null && !receivedAt.isBefore(sim.since())) {
      return List.of();
    }
    LocalDate day = end.minusNanos(1).atZone(Kst.ZONE).toLocalDate();
    int s =
        (int)
            (Duration.between(day.atStartOfDay(Kst.ZONE).toInstant(), end).toMinutes()
                / PlantModel.INTERVAL.toMinutes());

    List<InjectionRow> active =
        injections.stream()
            .filter(j -> !end.isBefore(j.startedAt()) && end.isBefore(j.endsAt()))
            .toList();
    Set<String> faults = new HashSet<>();
    for (InjectionRow j : active) if (j.type().equals("fault")) faults.add(j.deviceId());

    boolean backfill = receivedAt.isBefore(now.minus(BACKFILL_AGE));
    Weather fixed = !backfill && sim != null ? Weather.fromLabel(sim.weather()) : null;

    var slot = PlantModel.slot(rt.spec, day, s, fixed, faults, effects);
    if (slot == null) return List.of();
    TelemetryReport report = Telemetry.report(rt.spec, slot, rt.counters, backfill, effects);
    if (report == null) return List.of();

    List<TelemetryReport> reports = new ArrayList<>();
    InjectionRow rtuDelay =
        active.stream()
            .filter(j -> j.type().equals("delay") && j.targetKind().equals("rtu"))
            .max(Comparator.comparing(InjectionRow::endsAt))
            .orElse(null);
    if (rtuDelay != null) {
      report = report.withSentAt(max(report.sentAt(), rtuDelay.endsAt()));
    } else {
      // 인버터 지연: 그 인버터 계측만 따로 떼어 끝나는 시각에 보낸다.
      for (InjectionRow j : active) {
        if (!j.type().equals("delay") || j.deviceId() == null) continue;
        var delayed =
            report.inverters().stream().filter(i -> i.deviceId().equals(j.deviceId())).toList();
        if (delayed.isEmpty()) continue;
        report =
            report.withInverters(
                report.inverters().stream()
                    .filter(i -> !i.deviceId().equals(j.deviceId()))
                    .toList());
        reports.add(
            new TelemetryReport(
                report.plantId(),
                report.rtuId(),
                report.intervalStart(),
                report.intervalEnd(),
                max(report.sentAt(), j.endsAt()),
                report.responseMs(),
                false,
                report.backfill(),
                delayed,
                List.of(),
                List.of(),
                report.weather()));
      }
    }
    reports.addFirst(report);
    if (active.stream().anyMatch(j -> j.type().equals("duplicate"))) {
      reports.add(report.withSentAt(report.sentAt().plusSeconds(1)));
    }
    return reports;
  }

  private static Instant max(Instant a, Instant b) {
    return a.isAfter(b) ? a : b;
  }
}
