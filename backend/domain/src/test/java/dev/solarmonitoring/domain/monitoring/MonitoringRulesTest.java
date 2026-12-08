package dev.solarmonitoring.domain.monitoring;

import static dev.solarmonitoring.domain.monitoring.MonitoringRules.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.KstTimes;
import dev.solarmonitoring.domain.alarm.AlarmType;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 프론트 domain/monitoring/rules.test.ts와 같은 사례 */
class MonitoringRulesTest {

  static Instant at(int h, int m, int s) {
    return KstTimes.kst(2026, 12, 3, h, m, s);
  }

  static Instant at(int h, int m) {
    return at(h, m, 0);
  }

  @Nested
  class MON_006_계통_상태 {

    @ParameterizedTest(name = "선간전압 {0} V → {1}")
    @CsvSource({
      "380, NORMAL",
      "342, NORMAL",
      "418, NORMAL",
      "341.9, ABNORMAL_VOLTAGE",
      "418.1, ABNORMAL_VOLTAGE",
      "10.1, ABNORMAL_VOLTAGE",
      "10, OUTAGE",
      "0, OUTAGE",
      ", OUTAGE"
    })
    void 선간전압(Double v, GridStatus expected) {
      assertThat(gridStatus(v, VoltageType.LINE)).isEqualTo(expected);
    }

    @ParameterizedTest(name = "상전압 {0} V → {1}")
    @CsvSource({
      "220, NORMAL",
      "207, NORMAL",
      "233, NORMAL",
      "206.9, ABNORMAL_VOLTAGE",
      "233.1, ABNORMAL_VOLTAGE",
      "9, OUTAGE"
    })
    void 상전압(Double v, GridStatus expected) {
      assertThat(gridStatus(v, VoltageType.PHASE)).isEqualTo(expected);
    }
  }

  @Nested
  class MON_007_통신_상태 {

    final Instant ref = at(10, 45);

    @Test
    void 십오분_안에_2개_이상_받으면_정상() {
      assertThat(commStatus(List.of(at(10, 35), at(10, 40)), ref)).isEqualTo(CommStatus.NORMAL);
    }

    @Test
    void 하나뿐이면_비정상() {
      assertThat(commStatus(List.of(at(10, 40)), ref)).isEqualTo(CommStatus.ABNORMAL);
    }

    @Test
    void 십오분_경계는_넣지_않고_기준시간_이후는_세지_않는다() {
      assertThat(commStatus(List.of(at(10, 30), at(10, 40)), ref)).isEqualTo(CommStatus.ABNORMAL);
      assertThat(commStatus(List.of(at(10, 30, 1), at(10, 45)), ref)).isEqualTo(CommStatus.NORMAL);
      assertThat(commStatus(List.of(at(10, 40), at(10, 50)), ref)).isEqualTo(CommStatus.ABNORMAL);
    }
  }

  @Nested
  class MON_008_운영_상태 {

    @Test
    void DC_전류_0점5A_초과면_운영중_이하면_정지() {
      assertThat(operationStatus(CommStatus.NORMAL, 0.51)).isEqualTo(OperationStatus.RUNNING);
      assertThat(operationStatus(CommStatus.NORMAL, 0.5)).isEqualTo(OperationStatus.STOPPED);
      assertThat(operationStatus(CommStatus.NORMAL, null)).isEqualTo(OperationStatus.STOPPED);
    }

    @Test
    void 통신_비정상이면_OLD() {
      assertThat(operationStatus(CommStatus.ABNORMAL, 100.0)).isEqualTo(OperationStatus.OLD);
    }
  }

  @Nested
  class MON_009_최대출력 {

    @Test
    void 최대값과_발생_시각_같은_값이면_처음_시각() {
      var series =
          List.of(
              new TimedValue(at(10, 40), 712.4),
              new TimedValue(at(10, 30), 712.4),
              new TimedValue(at(11, 0), 700));
      assertThat(maxWithFirstTime(series)).isEqualTo(new MaxValue(712.4, at(10, 30)));
    }

    @Test
    void 값이_없으면_0() {
      assertThat(maxWithFirstTime(List.of())).isEqualTo(new MaxValue(0, null));
    }
  }

  @Nested
  class MON_010_발전량 {

    @Test
    void 오분_구간_0점1kWh_이상만_원값으로_더한다() {
      assertThat(sumCountedEnergy(List.of(0.05, 0.1, 0.099, 2.34, 0.15)))
          .isCloseTo(2.59, within(1e-10));
    }

    @Test
    void 기준값을_바꿀_수_있다() {
      assertThat(sumCountedEnergy(List.of(0.05, 0.1, 0.5), 0.2)).isEqualTo(0.5);
    }

    @Test
    void MON_015_한국_시간_시간대별로_나눈다() {
      double[] hours =
          hourlyEnergy(
              List.of(
                  new TimedValue(at(9, 55), 1),
                  new TimedValue(at(10, 0), 2),
                  new TimedValue(at(10, 5), 0.05)));
      assertThat(hours).hasSize(24);
      assertThat(hours[9]).isEqualTo(1);
      assertThat(hours[10]).isEqualTo(2);
    }
  }

  @Nested
  class MON_011_발전시간 {

    @Test
    void 발전량_나누기_발전소_용량() {
      assertThat(generationHours(1444.8, 998)).isCloseTo(1.4477, within(1e-4));
      assertThat(generationHours(100, 0)).isZero();
    }
  }

  @Nested
  class MON_012_전압_MON_013_전류 {

    @Test
    void RST_전압_중_10V_이상_값만_평균() {
      assertThat(
              averageVoltage(List.of(new PhaseValues(380, 382, 384), new PhaseValues(0, 9.9, 386))))
          .isEqualTo(383);
    }

    @Test
    void 십V_이상_값이_없으면_0() {
      assertThat(averageVoltage(List.of(new PhaseValues(1, 2, 3)))).isZero();
      assertThat(averageVoltage(List.of())).isZero();
    }

    @Test
    void 인버터별_RST_평균을_모두_더한다() {
      assertThat(totalCurrent(List.of(new PhaseValues(100, 101, 102), new PhaseValues(50, 50, 53))))
          .isEqualTo(152);
    }
  }

  @Nested
  class MON_014_이용률 {

    @Test
    void 당일_발전량_나누기_설비용량_곱하기_24시간() {
      assertThat(utilizationPercent(1444.8, 998)).isCloseTo(6.032, within(1e-3));
      assertThat(utilizationPercent(2400, 100)).isEqualTo(100);
      assertThat(utilizationPercent(10, 0)).isZero();
    }
  }

  @Nested
  class 인버터_상태 {

    @Test
    void 통신_비정상이면_알람과_관계없이_OLD() {
      assertThat(inverterStatus(CommStatus.ABNORMAL, List.of(AlarmType.INVERTER_FAULT), 10))
          .isEqualTo(InverterStatus.OLD);
    }

    @Test
    void 해제되지_않은_알람_중_가장_높은_등급의_유형() {
      assertThat(
              inverterStatus(
                  CommStatus.NORMAL,
                  List.of(AlarmType.LOW_GENERATION, AlarmType.INVERTER_FAULT),
                  10))
          .isEqualTo(InverterStatus.FAULT);
      assertThat(inverterStatus(CommStatus.NORMAL, List.of(AlarmType.LOW_GENERATION), 10))
          .isEqualTo(InverterStatus.LOW_GENERATION);
    }

    @Test
    void 알람이_없으면_DC_전류로_정상과_정지를_나눈다() {
      assertThat(inverterStatus(CommStatus.NORMAL, List.of(), 0.6)).isEqualTo(InverterStatus.OK);
      assertThat(inverterStatus(CommStatus.NORMAL, List.of(), 0.5))
          .isEqualTo(InverterStatus.STOPPED);
    }
  }

  @Test
  void API_글자_값은_소문자_밑줄이다() {
    assertThat(GridStatus.ABNORMAL_VOLTAGE.code()).isEqualTo("abnormal_voltage");
    assertThat(InverterStatus.LOW_GENERATION.code()).isEqualTo("low_generation");
  }
}
