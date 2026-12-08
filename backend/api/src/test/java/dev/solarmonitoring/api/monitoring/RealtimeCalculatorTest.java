package dev.solarmonitoring.api.monitoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.api.monitoring.MonitoringData.ActiveAlarm;
import dev.solarmonitoring.api.monitoring.MonitoringData.Inverter;
import dev.solarmonitoring.api.monitoring.MonitoringData.Plant;
import dev.solarmonitoring.api.monitoring.MonitoringData.PlantInput;
import dev.solarmonitoring.api.monitoring.MonitoringData.Reading;
import dev.solarmonitoring.api.monitoring.MonitoringData.WeatherRow;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class RealtimeCalculatorTest {

  /** 2026-06-01 12:00:30 KST */
  static final Instant NOW = Instant.parse("2026-06-01T03:00:30Z");

  static final Plant PLANT =
      new Plant(
          "p1",
          "biz",
          "가상1",
          "전남 해남군",
          34.5,
          126.6,
          200,
          LocalDate.of(2022, 1, 1),
          VoltageType.LINE);
  static final Inverter A = new Inverter("INV-001", "p1", "INV-01");
  static final Inverter B = new Inverter("INV-002", "p1", "INV-02");

  /** 구간 끝 end(분 단위, NOW 기준 몇 분 전), 수신은 끝 + 12초 */
  static Reading reading(String id, int endMinutesAgo, double kw, double v, double energy) {
    Instant end = Instant.parse("2026-06-01T03:00:00Z").minusSeconds(endMinutesAgo * 60L);
    return new Reading(
        id,
        end.minusSeconds(300),
        end.plusSeconds(12),
        kw,
        v,
        v,
        v,
        10,
        11,
        12,
        kw > 0 ? kw * 1000 / 650 : 0,
        30,
        1000 + energy,
        energy);
  }

  static PlantInput input(List<Reading> readings, List<ActiveAlarm> alarms) {
    return new PlantInput(
        PLANT, List.of(A, B), readings, 650.0, new WeatherRow("맑음", 21.5, 10), alarms);
  }

  @Test
  void 통신_정상_인버터는_최신값_두절_인버터는_null과_OLD() {
    var rs = new ArrayList<Reading>();
    for (int m = 0; m <= 10; m += 5) rs.add(reading("INV-001", m, 50, 380, 4));
    rs.add(reading("INV-002", 30, 40, 380, 3)); // 30분 전이 마지막
    var r = RealtimeCalculator.calculate(input(rs, List.of()), NOW).realtime();

    var a = r.inverters().get(0);
    assertThat(a.commStatus()).isEqualTo("normal");
    assertThat(a.status()).isEqualTo("ok");
    assertThat(a.outputKw()).isEqualTo(50);
    assertThat(a.currentA()).isCloseTo(11, within(1e-9));
    assertThat(a.cumulativeEnergyKwh()).isEqualTo(1004);
    assertThat(a.lastReceivedAt()).isEqualTo(Instant.parse("2026-06-01T03:00:12Z"));

    var b = r.inverters().get(1);
    assertThat(b.commStatus()).isEqualTo("abnormal");
    assertThat(b.status()).isEqualTo("old");
    assertThat(b.outputKw()).isNull();
    assertThat(b.todayMaxOutput()).isNull();
    assertThat(b.lastReceivedAt()).isEqualTo(Instant.parse("2026-06-01T02:30:12Z"));

    // 발전소는 통신 정상, 현재 출력·전압·전류는 통신 정상 인버터만
    assertThat(r.comm().status()).isEqualTo("normal");
    assertThat(r.currentOutputKw()).isEqualTo(50);
    assertThat(r.voltageV()).isEqualTo(380);
    assertThat(r.currentA()).isCloseTo(11, within(1e-9));
    assertThat(r.grid().status()).isEqualTo("normal");
    assertThat(r.operation().status()).isEqualTo("running");
    assertThat(r.irradianceWm2()).isEqualTo(650);
    assertThat(r.weather().condition()).isEqualTo("맑음");
    assertThat(r.updatedAt()).isEqualTo(Instant.parse("2026-06-01T03:00:12Z"));
  }

  @Test
  void 당일_발전량은_0점1kWh_이상_구간만_더하고_시간대는_구간_시작_기준() {
    var rs =
        List.of(
            reading("INV-001", 0, 50, 380, 4), // 11:55~12:00 → 11시
            reading("INV-002", 0, 1, 380, 0.05), // 0.1 미만 제외
            reading("INV-001", 5, 48, 380, 4)); // 11:50~11:55 → 11시
    var r = RealtimeCalculator.calculate(input(rs, List.of()), NOW).realtime();
    assertThat(r.todayEnergyKwh()).isEqualTo(8);
    assertThat(r.hourlyEnergyKwh()[11]).isEqualTo(8);
    assertThat(r.hourlyEnergyKwh()[12]).isZero();
    assertThat(r.utilizationPercent()).isCloseTo(8.0 / (200 * 24) * 100, within(1e-9));
    assertThat(r.generationHours()).isCloseTo(0.04, within(1e-9));
  }

  @Test
  void 최대출력은_같은_구간_합의_최대이고_같으면_처음_시각() {
    var rs =
        List.of(
            reading("INV-001", 10, 30, 380, 2.5), reading("INV-002", 10, 30, 380, 2.5), // 60
            reading("INV-001", 5, 40, 380, 3), reading("INV-002", 5, 20, 380, 2), // 60
            reading("INV-001", 0, 10, 380, 1), reading("INV-002", 0, 10, 380, 1));
    var r = RealtimeCalculator.calculate(input(rs, List.of()), NOW).realtime();
    assertThat(r.maxOutput().kw()).isEqualTo(60);
    assertThat(r.maxOutput().at()).isEqualTo(Instant.parse("2026-06-01T02:50:00Z"));
    assertThat(r.inverters().get(0).todayMaxOutput().kw()).isEqualTo(40);
    assertThat(r.inverters().get(0).todayMaxOutput().at())
        .isEqualTo(Instant.parse("2026-06-01T02:55:00Z"));
  }

  @Test
  void 발전소_통신이_끊기면_계통_전압_전류_일사량과_대시보드_값은_null() {
    var rs = List.of(reading("INV-001", 40, 50, 380, 4), reading("INV-002", 40, 50, 380, 4));
    var result = RealtimeCalculator.calculate(input(rs, List.of()), NOW);
    var r = result.realtime();
    assertThat(r.comm().status()).isEqualTo("abnormal");
    assertThat(r.grid().status()).isNull();
    assertThat(r.voltageV()).isNull();
    assertThat(r.irradianceWm2()).isNull();
    assertThat(r.operation().status()).isEqualTo("old");
    assertThat(r.operation().dcCurrentA()).isNull();
    assertThat(r.todayEnergyKwh()).isEqualTo(8);
    assertThat(result.snapshot().currentOutputKw()).isNull();
    assertThat(result.snapshot().todayEnergyKwh()).isNull();
    assertThat(result.snapshot().commStatus()).isEqualTo("abnormal");
  }

  @Test
  void 정전이면_계통_정전_운영_정지() {
    var rs = new ArrayList<Reading>();
    for (int m = 0; m <= 5; m += 5) {
      rs.add(reading("INV-001", m, 0, 0.4, 0));
      rs.add(reading("INV-002", m, 0, 0.4, 0));
    }
    var r = RealtimeCalculator.calculate(input(rs, List.of()), NOW).realtime();
    assertThat(r.grid().status()).isEqualTo("outage");
    assertThat(r.grid().voltageV()).isZero();
    assertThat(r.operation().status()).isEqualTo("stopped");
    assertThat(r.inverters().get(0).status()).isEqualTo("stopped");
  }

  @Test
  void 진행_중인_알람이_있으면_인버터_상태와_대시보드_등급에_반영() {
    var rs = new ArrayList<Reading>();
    for (int m = 0; m <= 5; m += 5) {
      rs.add(reading("INV-001", m, 50, 380, 4));
      rs.add(reading("INV-002", m, 50, 380, 4));
    }
    var alarms =
        List.of(
            new ActiveAlarm("p1", "INV-002", AlarmType.LOW_GENERATION, "info"),
            new ActiveAlarm("p1", "INV-002", AlarmType.INVERTER_FAULT, "critical"),
            new ActiveAlarm("p1", null, AlarmType.GRID_FAULT, "critical"));
    var result = RealtimeCalculator.calculate(input(rs, alarms), NOW);
    assertThat(result.realtime().inverters().get(1).status()).isEqualTo("fault");
    assertThat(result.realtime().inverters().get(0).status()).isEqualTo("ok");
    assertThat(result.snapshot().activeAlarmLevels())
        .containsExactly("info", "critical", "critical");
  }

  @Test
  void 수신_시각이_지금보다_늦은_계측은_쓰지_않는다() {
    var rs = List.of(reading("INV-001", 0, 50, 380, 4), reading("INV-001", 5, 48, 380, 4));
    var r =
        RealtimeCalculator.calculate(input(rs, List.of()), Instant.parse("2026-06-01T03:00:05Z"))
            .realtime();
    assertThat(r.inverters().get(0).outputKw()).isNull(); // 한 건만 받아 통신 비정상
    assertThat(r.inverters().get(0).lastReceivedAt())
        .isEqualTo(Instant.parse("2026-06-01T02:55:12Z"));
  }
}
