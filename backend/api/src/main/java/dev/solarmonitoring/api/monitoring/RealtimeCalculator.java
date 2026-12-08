package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.MonitoringData.ActiveAlarm;
import dev.solarmonitoring.api.monitoring.MonitoringData.PlantInput;
import dev.solarmonitoring.api.monitoring.MonitoringData.Reading;
import dev.solarmonitoring.api.monitoring.MonitoringViews.Comm;
import dev.solarmonitoring.api.monitoring.MonitoringViews.Grid;
import dev.solarmonitoring.api.monitoring.MonitoringViews.InverterRealtime;
import dev.solarmonitoring.api.monitoring.MonitoringViews.MaxOutput;
import dev.solarmonitoring.api.monitoring.MonitoringViews.Operation;
import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantInfo;
import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantRealtime;
import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantSnapshot;
import dev.solarmonitoring.api.monitoring.MonitoringViews.Weather;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.monitoring.CommStatus;
import dev.solarmonitoring.domain.monitoring.GridStatus;
import dev.solarmonitoring.domain.monitoring.MaxValue;
import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import dev.solarmonitoring.domain.monitoring.PhaseValues;
import dev.solarmonitoring.domain.monitoring.TimedValue;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 발전소 실시간 현황 계산 (MON-001~017). 프론트 가짜 API(mocks/data/plants.ts의 simulatePlant)와 같은 방식이며 판정은 domain
 * 규칙을 쓴다.
 *
 * <ul>
 *   <li>통신 판정은 수신 시각(received_at)으로 한다.
 *   <li>당일 값(발전량, 최대출력, 시간대별)은 오늘 0시(한국 시간)부터 시작한 구간만 쓴다.
 *   <li>출력 발생 시각은 구간 끝이다(09:55~10:00 구간은 10:00).
 * </ul>
 */
public final class RealtimeCalculator {

  static final Duration INTERVAL = Duration.ofMinutes(5);

  private RealtimeCalculator() {}

  public record Result(PlantRealtime realtime, PlantSnapshot snapshot) {}

  public static Result calculate(PlantInput in, Instant now) {
    var plant = in.plant();
    Instant todayStart = now.atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
    List<Reading> received =
        in.readings().stream().filter(r -> !r.receivedAt().isAfter(now)).toList();
    List<Reading> today = received.stream().filter(r -> !r.time().isBefore(todayStart)).toList();
    Map<String, List<Reading>> byDevice =
        received.stream().collect(Collectors.groupingBy(Reading::deviceId));
    Map<String, List<Reading>> todayByDevice =
        today.stream().collect(Collectors.groupingBy(Reading::deviceId));

    List<InverterRealtime> inverters = new ArrayList<>();
    List<Reading> liveLatest = new ArrayList<>();
    for (var inv : in.inverters()) {
      List<Reading> rs = byDevice.getOrDefault(inv.id(), List.of());
      CommStatus comm =
          MonitoringRules.commStatus(rs.stream().map(Reading::receivedAt).toList(), now);
      Reading latest = rs.stream().max(Comparator.comparing(Reading::time)).orElse(null);
      boolean live = comm == CommStatus.NORMAL && latest != null;
      if (live) liveLatest.add(latest);
      List<AlarmType> types =
          in.alarms().stream()
              .filter(a -> inv.id().equals(a.deviceId()))
              .map(ActiveAlarm::type)
              .toList();
      MaxValue max =
          MonitoringRules.maxWithFirstTime(
              todayByDevice.getOrDefault(inv.id(), List.of()).stream()
                  .map(r -> new TimedValue(r.time().plus(INTERVAL), r.activeKw()))
                  .toList());
      inverters.add(
          new InverterRealtime(
              inv.id(),
              inv.name(),
              MonitoringRules.inverterStatus(comm, types, live ? latest.dcCurrentA() : 0).code(),
              comm.code(),
              live ? latest.activeKw() : null,
              live ? avg(latest.voltageR(), latest.voltageS(), latest.voltageT()) : null,
              live ? avg(latest.currentR(), latest.currentS(), latest.currentT()) : null,
              live ? latest.temperatureC() : null,
              live ? new MaxOutput(max.value(), max.at()) : null,
              live ? latest.totalEnergyKwh() : null,
              latest == null
                  ? null
                  : rs.stream().map(Reading::receivedAt).max(Instant::compareTo).orElse(null)));
    }

    // 발전소 통신: 어느 인버터든 받은 주기통신 시각
    List<Instant> receivedAt = received.stream().map(Reading::receivedAt).distinct().toList();
    CommStatus plantComm = MonitoringRules.commStatus(receivedAt, now);
    boolean old = plantComm == CommStatus.ABNORMAL;

    List<PhaseValues> voltages =
        liveLatest.stream()
            .map(r -> new PhaseValues(r.voltageR(), r.voltageS(), r.voltageT()))
            .toList();
    List<PhaseValues> currents =
        liveLatest.stream()
            .map(r -> new PhaseValues(r.currentR(), r.currentS(), r.currentT()))
            .toList();
    double voltage = MonitoringRules.averageVoltage(voltages);
    double dcCurrentA = liveLatest.stream().mapToDouble(Reading::dcCurrentA).sum();
    double currentOutputKw = liveLatest.stream().mapToDouble(Reading::activeKw).sum();

    List<TimedValue> intervals =
        today.stream().map(r -> new TimedValue(r.time(), r.energyKwh())).toList();
    double todayEnergyKwh =
        MonitoringRules.sumCountedEnergy(intervals.stream().map(TimedValue::value).toList());

    // 발전소 출력 추이: 같은 구간 인버터 출력 합
    Map<Instant, Double> bySlot = new TreeMap<>();
    for (Reading r : today) bySlot.merge(r.time().plus(INTERVAL), r.activeKw(), Double::sum);
    MaxValue max =
        MonitoringRules.maxWithFirstTime(
            bySlot.entrySet().stream().map(e -> new TimedValue(e.getKey(), e.getValue())).toList());
    Instant updatedAt = receivedAt.stream().max(Instant::compareTo).orElse(null);
    GridStatus grid = MonitoringRules.gridStatus(voltage > 0 ? voltage : null, plant.voltageType());
    var weather = in.weather();

    var realtime =
        new PlantRealtime(
            new PlantInfo(
                plant.id(),
                plant.name(),
                plant.region(),
                plant.capacityKw(),
                plant.voltageType().code()),
            weather == null
                ? null
                : new Weather(
                    weather.condition(),
                    weather.temperatureC(),
                    weather.precipitationProbability()),
            updatedAt,
            new Grid(old ? null : grid.code(), old ? null : voltage),
            new Comm(plantComm.code()),
            new Operation(
                MonitoringRules.operationStatus(plantComm, dcCurrentA).code(),
                old ? null : dcCurrentA),
            currentOutputKw,
            todayEnergyKwh,
            new MaxOutput(max.value(), max.at()),
            MonitoringRules.utilizationPercent(todayEnergyKwh, plant.capacityKw()),
            MonitoringRules.generationHours(todayEnergyKwh, plant.capacityKw()),
            old ? null : voltage,
            old ? null : MonitoringRules.totalCurrent(currents),
            old ? null : in.irradianceWm2(),
            MonitoringRules.hourlyEnergy(intervals),
            inverters);

    var snapshot =
        new PlantSnapshot(
            plant.id(),
            plant.name(),
            plant.region(),
            plant.latitude(),
            plant.longitude(),
            plant.capacityKw(),
            old ? null : currentOutputKw,
            old ? null : todayEnergyKwh,
            plantComm.code(),
            in.alarms().stream().map(ActiveAlarm::level).toList());
    return new Result(realtime, snapshot);
  }

  private static double avg(double r, double s, double t) {
    return (r + s + t) / 3;
  }
}
