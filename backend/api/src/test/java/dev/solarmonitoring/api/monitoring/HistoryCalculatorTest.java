package dev.solarmonitoring.api.monitoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.api.monitoring.HistoryCalculator.Input;
import dev.solarmonitoring.api.monitoring.HistoryCalculator.InverterDay;
import dev.solarmonitoring.api.monitoring.HistoryCalculator.PlantDay;
import dev.solarmonitoring.api.monitoring.MonitoringData.Inverter;
import dev.solarmonitoring.api.monitoring.MonitoringData.Plant;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class HistoryCalculatorTest {

  /** 2026-03-05 설치 */
  static final Plant PLANT =
      new Plant(
          "p1",
          "biz",
          "가상1",
          "전남 해남군",
          34.5,
          126.6,
          100,
          LocalDate.of(2026, 3, 5),
          VoltageType.LINE);

  static final List<Inverter> INVERTERS =
      List.of(new Inverter("INV-001", "p1", "INV-01"), new Inverter("INV-002", "p1", "INV-02"));

  static Instant kst(String local) {
    return LocalDate.parse(local.substring(0, 10))
        .atTime(java.time.LocalTime.parse(local.substring(11)))
        .atZone(dev.solarmonitoring.domain.Kst.ZONE)
        .toInstant();
  }

  static Input input(
      PeriodUnit unit,
      String key,
      Instant now,
      Map<Instant, Double> hourly,
      Double previous,
      List<PlantDay> plantDays,
      List<InverterDay> inverterDays) {
    return new Input(
        PLANT,
        INVERTERS,
        PeriodRules.parsePeriod(unit, key),
        now,
        hourly,
        Map.of("INV-001", 6.0),
        previous,
        plantDays,
        inverterDays,
        1234);
  }

  @Test
  void 진행_중인_월간은_설치_전과_아직_오지_않은_날을_null로_두고_일_평균은_전일까지() {
    Instant now = kst("2026-03-12T13:30");
    var hourly =
        Map.of(
            kst("2026-03-10T11:00"), 4.0,
            kst("2026-03-11T12:00"), 2.0,
            kst("2026-03-12T10:00"), 3.0);
    var h =
        HistoryCalculator.calculate(
            input(PeriodUnit.MONTH, "2026-03", now, hourly, null, List.of(), List.of()));

    assertThat(h.inProgress()).isTrue();
    assertThat(h.until()).isEqualTo(now);
    assertThat(h.totalEnergyKwh()).isEqualTo(9);
    assertThat(h.series()).hasSize(31);
    assertThat(h.series().get(3).energyKwh()).isNull(); // 3/4: 설치 전
    assertThat(h.series().get(4).energyKwh()).isZero(); // 3/5: 설치일
    assertThat(h.series().get(9).energyKwh()).isEqualTo(4);
    assertThat(h.series().get(11).energyKwh()).isEqualTo(3);
    assertThat(h.series().get(11).inProgress()).isTrue();
    assertThat(h.series().get(12).energyKwh()).isNull(); // 3/13: 아직 오지 않음
    assertThat(h.series().get(10).inProgress()).isFalse();
    // 3/5 ~ 3/11, 7일
    assertThat(h.dailyAverage().days()).isEqualTo(7);
    assertThat(h.dailyAverage().energyKwh()).isCloseTo(6.0 / 7, within(1e-9));
    assertThat(h.peak().energyKwh()).isEqualTo(4);
    assertThat(h.peak().start()).isEqualTo(kst("2026-03-10T00:00"));
    // 전년 동월은 설치 전이라 비교하지 않는다.
    assertThat(h.comparison().previousEnergyKwh()).isNull();
    assertThat(h.comparison().changePercent()).isNull();
    assertThat(h.comparison().until()).isEqualTo(kst("2025-03-12T13:30"));
    assertThat(h.cumulativeEnergyKwh()).isEqualTo(1234);
  }

  @Test
  void 일간은_시간_막대와_전일_비교() {
    Instant now = kst("2026-03-20T09:00");
    var hourly = Map.of(kst("2026-03-15T10:00"), 5.0, kst("2026-03-15T11:00"), 5.0);
    var h =
        HistoryCalculator.calculate(
            input(PeriodUnit.DAY, "2026-03-15", now, hourly, 8.0, List.of(), List.of()));
    assertThat(h.inProgress()).isFalse();
    assertThat(h.series()).hasSize(24);
    assertThat(h.series().get(10).energyKwh()).isEqualTo(5);
    assertThat(h.series().get(23).energyKwh()).isZero();
    assertThat(h.dailyAverage()).isNull();
    assertThat(h.comparison().changePercent()).isEqualTo(25);
    // 같은 값이면 처음 시각
    assertThat(h.peak().start()).isEqualTo(kst("2026-03-15T10:00"));
  }

  @Test
  void 최대출력과_가동률은_날짜별_통계를_합친다() {
    Instant now = kst("2026-03-20T09:00");
    var plantDays =
        List.of(
            new PlantDay(kst("2026-03-16T12:00"), 80),
            new PlantDay(kst("2026-03-15T11:00"), 80), // 같은 값이면 앞선 날짜
            new PlantDay(null, 0));
    var inverterDays =
        List.of(
            new InverterDay("INV-001", 40, kst("2026-03-16T12:00"), 100, 90),
            new InverterDay("INV-001", 45, kst("2026-03-17T12:00"), 100, 100),
            new InverterDay("INV-002", 0, null, 0, 0));
    var h =
        HistoryCalculator.calculate(
            input(PeriodUnit.MONTH, "2026-03", now, Map.of(), 0.0, plantDays, inverterDays));
    assertThat(h.maxOutput().kw()).isEqualTo(80);
    assertThat(h.maxOutput().at()).isEqualTo(kst("2026-03-15T11:00"));
    var a = h.inverters().get(0);
    assertThat(a.energyKwh()).isEqualTo(6);
    assertThat(a.maxOutput().kw()).isEqualTo(45);
    assertThat(a.availabilityPercent()).isEqualTo(95);
    var b = h.inverters().get(1);
    assertThat(b.energyKwh()).isZero();
    assertThat(b.maxOutput().at()).isNull();
    assertThat(b.availabilityPercent()).isNull();
    // 비교 값이 0이면 증감률 없음
    assertThat(h.comparison().changePercent()).isNull();
  }

  @Test
  void 년간은_월_막대() {
    Instant now = kst("2026-12-09T10:00");
    var hourly = Map.of(kst("2026-03-15T10:00"), 5.0, kst("2026-12-09T09:00"), 1.0);
    var h =
        HistoryCalculator.calculate(
            input(PeriodUnit.YEAR, "2026", now, hourly, null, List.of(), List.of()));
    assertThat(h.series()).hasSize(12);
    assertThat(h.series().get(0).energyKwh()).isNull(); // 1월: 설치 전
    assertThat(h.series().get(2).energyKwh()).isEqualTo(5);
    assertThat(h.series().get(11).energyKwh()).isEqualTo(1);
    assertThat(h.series().get(11).inProgress()).isTrue();
    assertThat(h.peak().start()).isEqualTo(kst("2026-03-01T00:00"));
  }
}
