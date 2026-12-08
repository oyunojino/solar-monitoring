package dev.solarmonitoring.simulator.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.monitoring.VoltageType;
import dev.solarmonitoring.simulator.model.PlantSpec.InverterSpec;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** 프론트 가짜 API(mocks/data/sim.ts)에서 뽑은 값과 같은지, 모델의 성질이 맞는지 */
class PlantModelTest {

  static final LocalDate DAY = LocalDate.of(2026, 6, 1);

  /** 가짜 API 시드와 같은 발전소: 인버터 정격 = 설비용량 ÷ 인버터 수 */
  static PlantSpec plant(
      String id, double capacityKw, int count, double performance, Map<Integer, Double> derated) {
    List<InverterSpec> invs = new ArrayList<>();
    for (int n = 1; n <= count; n++) {
      invs.add(InverterSpec.of(id, "INV-" + n, n, capacityKw / count, derated.get(n), null));
    }
    return new PlantSpec(
        id,
        "rtu-" + id,
        LocalDate.of(2020, 1, 1),
        35,
        VoltageType.LINE,
        performance,
        invs,
        List.of("SEN-1"),
        List.of(),
        null,
        null);
  }

  static final PlantSpec HAESSAL1 = plant("p-haessal1", 998, 10, 0.46, Map.of(4, 0.65));
  static final PlantSpec PUREUNDEUL = plant("p-pureundeul", 880, 8, 0.45, Map.of(2, 0.7));

  static Slot slot(PlantSpec p, int s) {
    return PlantModel.slot(p, DAY, s, null, Set.of());
  }

  static List<Double> kws(Slot slot, int n) {
    return slot.outputs().stream().limit(n).map(Slot.Output::kw).toList();
  }

  @Test
  void 해시와_난수는_가짜_API와_같다() {
    assertThat(Rng.hashOf("p-haessal1")).isEqualTo(8993);
    assertThat(Rng.hashOf("p-haessal1-inv1")).isEqualTo(1390);
    assertThat(Rng.hashOf("p-haessal1irr")).isEqualTo(614);
    assertThat(Rng.hashOf("가나다")).isEqualTo(9549);
    assertThat(Rng.mix(1, 2, 3)).isEqualTo(0.668277614749968);
    assertThat(Rng.mix(9972, 20605, 288)).isEqualTo(0.9088372397236526);
    assertThat(Rng.mix(0, 0, 0)).isEqualTo(0.9787550801411271);
    assertThat(Rng.mix(4321, 20000, 17)).isEqualTo(0.640625886619091);
  }

  @Test
  void 인버터_출력과_일사량은_가짜_API와_같다() {
    var s100 = slot(HAESSAL1, 100);
    assertThat(s100.irradianceWm2()).isCloseTo(374.507435, within(1e-5));
    assertThat(kws(s100, 4))
        .usingComparatorForType(
            (a, b) -> Math.abs(a - b) < 1e-5 ? 0 : Double.compare(a, b), Double.class)
        .containsExactly(19.527588, 20.28833, 20.662403, 13.198826);

    var s144 = slot(HAESSAL1, 144);
    assertThat(s144.irradianceWm2()).isCloseTo(672.434418, within(1e-5));
    assertThat(s144.outputs().get(0).kw()).isCloseTo(37.4501, within(1e-5));

    // 출력 저하 인버터(INV-02)는 이 구간에 트립으로 0
    var p144 = slot(PUREUNDEUL, 144);
    assertThat(p144.outputs().get(0).kw()).isCloseTo(44.520775, within(1e-5));
    assertThat(p144.outputs().get(1).kw()).isZero();
    assertThat(slot(PUREUNDEUL, 100).outputs().get(1).kw()).isCloseTo(17.452526, within(1e-5));
  }

  @Test
  void 날짜별_날씨는_가짜_API와_같다() {
    var expected = List.of("구름많음", "맑음", "맑음", "흐림", "비", "맑음", "맑음");
    for (int k = 0; k < expected.size(); k++) {
      var w = PlantModel.slot(HAESSAL1, DAY.plusDays(k), 144, null, Set.of()).weather();
      assertThat(w.label()).as("6월 %d일", k + 1).isEqualTo(expected.get(k));
    }
  }

  @Test
  void 밤에는_0이고_정격을_넘지_않는다() {
    for (int s = 1; s <= SolarCurve.SLOTS_PER_DAY; s++) {
      var slot = slot(HAESSAL1, s);
      for (var o : slot.outputs()) {
        assertThat(o.kw()).isBetween(0.0, o.inverter().ratedKw());
        if (slot.sun() == 0) assertThat(o.kw()).isZero();
      }
    }
    assertThat(slot(HAESSAL1, 60).outputs()).allMatch(o -> o.kw() == 0);
  }

  @Test
  void 같은_입력이면_같은_값() {
    assertThat(slot(HAESSAL1, 150)).isEqualTo(slot(HAESSAL1, 150));
  }

  @Test
  void 설치일_전에는_슬롯이_없다() {
    assertThat(PlantModel.slot(HAESSAL1, LocalDate.of(2019, 12, 31), 144, null, Set.of())).isNull();
  }

  @Test
  void 고정_날씨는_계절_곱하기_고정_계수() {
    var rain = PlantModel.slot(HAESSAL1, DAY, 144, Weather.RAIN, Set.of());
    assertThat(rain.weather()).isEqualTo(Weather.RAIN);
    assertThat(rain.weatherFactor()).isCloseTo(SolarCurve.season(DAY) * 0.38, within(1e-12));
  }

  @Test
  void 장애_주입_인버터는_출력_0이고_장애_표시() {
    var slot = PlantModel.slot(HAESSAL1, DAY, 144, null, Set.of("INV-1"));
    assertThat(slot.outputs().get(0).kw()).isZero();
    assertThat(slot.outputs().get(0).fault()).isTrue();
    assertThat(slot.outputs().get(2).kw()).isPositive();
  }

  @Test
  void 통신_두절과_정전은_시각_이후부터() {
    var lostAt = PlantModel.slotEnd(DAY, 144);
    var outageAt = PlantModel.slotEnd(DAY, 150);
    var p =
        new PlantSpec(
            HAESSAL1.plantId(),
            HAESSAL1.rtuId(),
            HAESSAL1.installedOn(),
            35,
            VoltageType.LINE,
            0.46,
            List.of(
                InverterSpec.of("p-haessal1", "INV-1", 1, 99.8, null, lostAt),
                InverterSpec.of("p-haessal1", "INV-2", 2, 99.8, null, null)),
            List.of(),
            List.of(),
            outageAt,
            null);
    // 구간 끝 + 12초에 받으므로 두절 시각과 끝이 같은 슬롯부터 못 받는다
    assertThat(PlantModel.slot(p, DAY, 143, null, Set.of()).outputs().get(0).kw()).isNotNull();
    assertThat(PlantModel.slot(p, DAY, 144, null, Set.of()).outputs().get(0).kw()).isNull();
    var out = PlantModel.slot(p, DAY, 151, null, Set.of());
    assertThat(out.outage()).isTrue();
    assertThat(out.outputs().get(1).kw()).isZero();
    assertThat(PlantModel.slot(p, DAY, 150, null, Set.of()).outage()).isFalse();
  }

  @Test
  void 보고의_구간_발전량은_출력_곱하기_5분이고_누적은_이어진다() {
    var counters = new Telemetry.Counters(new HashMap<>(Map.of("INV-1", 1000.0)), new HashMap<>());
    var r1 = Telemetry.report(HAESSAL1, slot(HAESSAL1, 144), counters, false);
    var inv = r1.inverters().get(0);
    assertThat(inv.energyKwh()).isCloseTo(inv.activeKw() * 5 / 60, within(1e-12));
    assertThat(inv.totalEnergyKwh()).isCloseTo(1000 + inv.energyKwh(), within(1e-9));
    var r2 = Telemetry.report(HAESSAL1, slot(HAESSAL1, 145), counters, false);
    assertThat(r2.inverters().get(0).totalEnergyKwh())
        .isCloseTo(inv.totalEnergyKwh() + r2.inverters().get(0).energyKwh(), within(1e-9));

    assertThat(r1.intervalStart()).isEqualTo(Instant.parse("2026-06-01T02:55:00Z"));
    assertThat(r1.intervalEnd()).isEqualTo(Instant.parse("2026-06-01T03:00:00Z"));
    assertThat(r1.sentAt()).isEqualTo(Instant.parse("2026-06-01T03:00:12Z"));
    assertThat(r1.weather().condition()).isEqualTo("구름많음");
  }

  @Test
  void 선간전압_발전소의_전압은_380V_부근() {
    var r = Telemetry.report(HAESSAL1, slot(HAESSAL1, 144), emptyCounters(), false);
    assertThat(r.inverters().get(0).voltageR()).isCloseTo(380, within(380 * 0.006 + 1e-9));
    assertThat(r.inverters().get(0).dcCurrentA()).isGreaterThan(0.5);
  }

  @Test
  void 받은_인버터가_없으면_보고가_없다() {
    var p =
        new PlantSpec(
            "p-x",
            "rtu-p-x",
            LocalDate.of(2020, 1, 1),
            35,
            VoltageType.LINE,
            0.45,
            List.of(InverterSpec.of("p-x", "INV-9", 1, 100, null, null)),
            List.of(),
            List.of(),
            null,
            Instant.EPOCH);
    assertThat(
            Telemetry.report(
                p, PlantModel.slot(p, DAY, 144, null, Set.of()), emptyCounters(), false))
        .isNull();
  }

  @Test
  void MLPE_모듈_계수는_가짜_API와_같다() {
    // p-haessal2 M01~M03, 그늘 모듈 아님
    assertThat(PlantSpec.ModuleSpec.of("p-haessal2", "M01", false).factor())
        .isCloseTo(0.5114037122678944, within(1e-12));
    assertThat(PlantSpec.ModuleSpec.of("p-haessal2", "M02", false).factor())
        .isCloseTo(0.5192340950346273, within(1e-12));
    assertThat(PlantSpec.ModuleSpec.of("p-haessal2", "M03", false).factor())
        .isCloseTo(0.5006702858710942, within(1e-12));
  }

  static Telemetry.Counters emptyCounters() {
    return new Telemetry.Counters(new HashMap<>(), new HashMap<>());
  }
}
