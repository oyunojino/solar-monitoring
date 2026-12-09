package dev.solarmonitoring.simulator.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.simulator.model.ControlEffects;
import dev.solarmonitoring.simulator.model.PlantModel;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.model.PlantSpec.InverterSpec;
import dev.solarmonitoring.simulator.model.Telemetry;
import dev.solarmonitoring.simulator.source.SimulatorSource.InjectionRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.SimPlantRow;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ReportPlannerTest {

  static final LocalDate DAY = LocalDate.of(2026, 6, 1);

  /** 12:00 구간 끝 */
  static final Instant NOON = PlantModel.slotEnd(DAY, 144);

  static final PlantSpec PLANT =
      new PlantSpec(
          "p-haessal1",
          "rtu-p-haessal1",
          LocalDate.of(2022, 4, 15),
          35.5,
          VoltageType.LINE,
          0.46,
          List.of(
              InverterSpec.of("p-haessal1", "INV-001", 1, 99.8, null, null),
              InverterSpec.of("p-haessal1", "INV-002", 2, 99.8, null, null)),
          List.of("SEN-001"),
          List.of(PlantSpec.ModuleSpec.of("p-haessal1", "M01", false)),
          null,
          null);

  static PlantRuntime runtime(Instant cursor) {
    return new PlantRuntime(
        PLANT, cursor, new Telemetry.Counters(new HashMap<>(), new HashMap<>()));
  }

  static InjectionRow inj(String kind, String device, String type, Instant from, Instant to) {
    return new InjectionRow(1, PLANT.plantId(), kind, device, type, from, to);
  }

  static final Duration D12 = Telemetry.RECEIVE_DELAY;

  @Test
  void 구간_끝_12초_뒤에_하나씩_보낸다() {
    var rt = runtime(NOON);
    assertThat(ReportPlanner.advance(rt, NOON.plusSeconds(11), null, List.of(), 100)).isEmpty();
    var out = ReportPlanner.advance(rt, NOON.plus(D12), null, List.of(), 100);
    assertThat(out)
        .singleElement()
        .satisfies(r -> {
          assertThat(r.intervalEnd()).isEqualTo(NOON);
          assertThat(r.backfill()).isFalse();
          assertThat(r.inverters()).hasSize(2);
          assertThat(r.sensors()).hasSize(1);
          assertThat(r.mlpe()).hasSize(1);
        });
    assertThat(rt.cursor()).isEqualTo(NOON.plus(PlantModel.INTERVAL));
  }

  @Test
  void 밀린_구간은_한_번에_최대_개수까지_만들고_오래된_것은_과거_채우기로_표시() {
    var rt = runtime(NOON);
    var now = NOON.plus(Duration.ofHours(1)).plus(D12);
    var first = ReportPlanner.advance(rt, now, null, List.of(), 5);
    assertThat(first).hasSize(5).allMatch(TelemetryReport::backfill);
    var rest = ReportPlanner.advance(rt, now, null, List.of(), 100);
    assertThat(rest).hasSize(8);
    assertThat(rest.getLast().backfill()).isFalse();
  }

  @Test
  void 누적_전력량은_구간마다_이어진다() {
    var rt = runtime(NOON);
    var out =
        ReportPlanner.advance(
            rt, NOON.plus(Duration.ofMinutes(10)).plus(D12), null, List.of(), 100);
    var a = out.get(0).inverters().get(0);
    var b = out.get(1).inverters().get(0);
    assertThat(b.totalEnergyKwh()).isCloseTo(a.totalEnergyKwh() + b.energyKwh(), within(2e-3));
  }

  @Test
  void 정지한_발전소는_정지_시각_이후_보내지_않는다() {
    var rt = runtime(NOON);
    var stopped = new SimPlantRow(PLANT.plantId(), false, NOON.plus(Duration.ofMinutes(5)), "auto");
    var out =
        ReportPlanner.advance(
            rt, NOON.plus(Duration.ofMinutes(15)).plus(D12), stopped, List.of(), 100);
    assertThat(out).extracting(TelemetryReport::intervalEnd).containsExactly(NOON);
  }

  @Test
  void 고정_날씨는_실시간_보고에만_적용한다() {
    var sim = new SimPlantRow(PLANT.plantId(), true, null, "비");
    var live = ReportPlanner.advance(runtime(NOON), NOON.plus(D12), sim, List.of(), 1);
    assertThat(live.getFirst().weather().condition()).isEqualTo("비");
    var old =
        ReportPlanner.advance(runtime(NOON), NOON.plus(Duration.ofDays(1)), sim, List.of(), 1);
    assertThat(old.getFirst().weather().condition()).isNotEqualTo("비");
  }

  @Test
  void 장애_주입_인버터는_fault_상태와_출력_0() {
    var j = inj("inverter", "INV-002", "fault", NOON.minusSeconds(60), NOON.plusSeconds(60));
    var r = ReportPlanner.advance(runtime(NOON), NOON.plus(D12), null, List.of(j), 1).getFirst();
    assertThat(r.inverters().get(1).state()).isEqualTo("fault");
    assertThat(r.inverters().get(1).activeKw()).isZero();
    assertThat(r.inverters().get(0).state()).isEqualTo("normal");
  }

  @Test
  void RTU_지연_주입은_끝날_때_밀린_보고를_보낸다() {
    var endsAt = NOON.plus(Duration.ofMinutes(12));
    var j = inj("rtu", null, "delay", NOON.minusSeconds(1), endsAt);
    var rt = runtime(NOON);
    assertThat(ReportPlanner.advance(rt, endsAt.minusSeconds(1), null, List.of(j), 100)).isEmpty();
    assertThat(rt.held()).hasSize(3); // 12:00, 12:05, 12:10
    var out = ReportPlanner.advance(rt, endsAt, null, List.of(j), 100);
    assertThat(out).extracting(TelemetryReport::sentAt).containsOnly(endsAt);
    assertThat(out)
        .extracting(TelemetryReport::intervalEnd)
        .containsExactly(NOON, NOON.plusSeconds(300), NOON.plusSeconds(600));
  }

  @Test
  void 인버터_지연_주입은_그_인버터_계측만_늦게_보낸다() {
    var endsAt = NOON.plus(Duration.ofMinutes(3));
    var j = inj("inverter", "INV-002", "delay", NOON.minusSeconds(1), endsAt);
    var rt = runtime(NOON);
    var now = ReportPlanner.advance(rt, NOON.plus(D12), null, List.of(j), 1);
    assertThat(now)
        .singleElement()
        .satisfies(r ->
            assertThat(r.inverters())
                .extracting(TelemetryReport.InverterReading::deviceId)
                .containsExactly("INV-001"));
    var later = ReportPlanner.advance(rt, endsAt, null, List.of(j), 0);
    assertThat(later)
        .singleElement()
        .satisfies(r -> {
          assertThat(r.inverters())
              .extracting(TelemetryReport.InverterReading::deviceId)
              .containsExactly("INV-002");
          assertThat(r.sentAt()).isEqualTo(endsAt);
          assertThat(r.mlpe()).isEmpty();
        });
  }

  @Test
  void 중복_주입은_같은_보고를_1초_뒤_한_번_더_보낸다() {
    var j = inj("rtu", null, "duplicate", NOON.minusSeconds(1), NOON.plusSeconds(60));
    var rt = runtime(NOON);
    var out = ReportPlanner.advance(rt, NOON.plus(D12).plusSeconds(1), null, List.of(j), 1);
    assertThat(out).hasSize(2);
    assertThat(out.get(1).intervalEnd()).isEqualTo(out.get(0).intervalEnd());
    assertThat(out.get(1).inverters()).isEqualTo(out.get(0).inverters());
    assertThat(out.get(1).sentAt()).isEqualTo(out.get(0).sentAt().plusSeconds(1));
  }

  @Test
  void 주입_기간_밖의_구간은_영향이_없다() {
    var j = inj("inverter", "INV-002", "fault", NOON.plusSeconds(1), NOON.plusSeconds(600));
    var r = ReportPlanner.advance(runtime(NOON), NOON.plus(D12), null, List.of(j), 1).getFirst();
    assertThat(r.inverters().get(1).state()).isEqualTo("normal");
  }

  @Test
  void 과거_채우기는_13개월_설치일_마지막_저장_중_가장_늦은_시점부터() {
    var now = Instant.parse("2026-12-08T03:00:00Z"); // 12시 KST
    var kstMidnight =
        LocalDate.of(2025, 11, 8).atStartOfDay(dev.solarmonitoring.domain.Kst.ZONE).toInstant();
    assertThat(Backfill.firstSlotEnd(PLANT, now, Period.ofMonths(13), null))
        .isEqualTo(kstMidnight.plus(PlantModel.INTERVAL));

    var young =
        new PlantSpec(
            PLANT.plantId(),
            PLANT.rtuId(),
            LocalDate.of(2026, 3, 1),
            35,
            VoltageType.LINE,
            0.45,
            PLANT.inverters(),
            List.of(),
            List.of(),
            null,
            null);
    assertThat(Backfill.firstSlotEnd(young, now, Period.ofMonths(13), null))
        .isEqualTo(Instant.parse("2026-02-28T15:05:00Z"));

    var lastStored = Instant.parse("2026-12-08T01:00:00Z"); // 10:00~10:05 구간
    assertThat(Backfill.firstSlotEnd(PLANT, now, Period.ofMonths(13), lastStored))
        .isEqualTo(Instant.parse("2026-12-08T01:10:00Z"));
  }

  @Test
  void 누적_시작값은_설치일부터_계산하고_저장값이_있으면_이어_쓴다() {
    var first = PlantModel.slotEnd(LocalDate.of(2022, 4, 17), 1); // 설치 후 이틀
    var c = Backfill.counters(PLANT, first, Map.of(), Map.of());
    double day1 = c.inverterKwh().get("INV-001");
    assertThat(day1).isBetween(100.0, 2 * 99.8 * 13);
    assertThat(c.moduleWh().get("M01")).isPositive();

    var stored =
        Backfill.counters(PLANT, first, Map.of("INV-001", 5.0, "INV-002", 6.0), Map.of("M01", 7.0));
    assertThat(stored.inverterKwh()).containsEntry("INV-001", 5.0).containsEntry("INV-002", 6.0);
    assertThat(stored.moduleWh()).containsEntry("M01", 7.0);
  }

  @Test
  void 제어_효과는_효력_시각_이후_구간부터_반영한다() {
    var effects = new ControlEffects();
    effects.add(
        "INV-001",
        new ControlEffects.Effect(
            NOON.minusSeconds(60), ControlItem.ACTIVE_POWER, new ControlSetting.Percent(10)));
    effects.add(
        "INV-002",
        new ControlEffects.Effect(NOON.plusSeconds(60), ControlItem.INVERTER_STOP, null));
    effects.add(
        "INV-002",
        new ControlEffects.Effect(
            NOON.minusSeconds(60),
            ControlItem.POWER_FACTOR,
            new ControlSetting.PowerFactor(ControlSetting.Direction.LEADING, 0.9)));
    var rt = runtime(NOON);
    var now = NOON.plus(PlantModel.INTERVAL).plus(D12);
    var out = ReportPlanner.advance(rt, now, null, List.of(), 100, effects);
    assertThat(out).hasSize(2);
    var noon = out.get(0).inverters();
    var next = out.get(1).inverters();
    // INV-001: 정격 99.8 kW의 10 %
    assertThat(noon.get(0).activeKw()).isPositive().isLessThanOrEqualTo(9.98);
    // INV-002: 12:00 구간은 진상 역률 0.9로 발전, 12:05 구간은 정지
    assertThat(noon.get(1).activeKw()).isGreaterThan(9.98);
    assertThat(noon.get(1).reactiveKvar()).isNegative();
    assertThat(
            noon.get(1).activeKw() / Math.hypot(noon.get(1).activeKw(), noon.get(1).reactiveKvar()))
        .isCloseTo(0.9, within(1e-4)); // 보고 값은 반올림한다
    assertThat(next.get(1).activeKw()).isZero();
    assertThat(next.get(1).dcCurrentA()).isZero();
    assertThat(next.get(1).reactiveKvar()).isZero();
  }
}
