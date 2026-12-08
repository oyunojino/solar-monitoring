package dev.solarmonitoring.domain.period;

import static dev.solarmonitoring.domain.period.PeriodRules.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.KstTimes;
import dev.solarmonitoring.domain.period.PeriodRules.AvailabilitySlot;
import dev.solarmonitoring.domain.period.PeriodRules.DateRangeError;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** 프론트 domain/monitoring/period.test.ts와 같은 사례 (표시 형식 사례는 화면 몫이라 뺐다) */
class PeriodRulesTest {

  static Instant D(int y, int m, int d, int h, int mi) {
    return KstTimes.kst(y, m, d, h, mi, 0);
  }

  static Instant D(int y, int m, int d) {
    return D(y, m, d, 0, 0);
  }

  static Instant D(int y, int m) {
    return D(y, m, 1);
  }

  static final Instant NOW = D(2026, 12, 3, 10, 45);

  @Nested
  class 기간_PMON_001 {

    @Test
    void 단위별_키와_범위() {
      assertThat(periodKey(PeriodUnit.DAY, NOW)).isEqualTo("2026-12-03");
      assertThat(periodKey(PeriodUnit.MONTH, NOW)).isEqualTo("2026-12");
      assertThat(periodKey(PeriodUnit.YEAR, NOW)).isEqualTo("2026");

      var day = parsePeriod(PeriodUnit.DAY, "2026-02-28");
      assertThat(day.start()).isEqualTo(D(2026, 2, 28));
      assertThat(day.end()).isEqualTo(D(2026, 3, 1));
      var month = parsePeriod(PeriodUnit.MONTH, "2026-12");
      assertThat(month.start()).isEqualTo(D(2026, 12));
      assertThat(month.end()).isEqualTo(D(2027, 1));
      var year = parsePeriod(PeriodUnit.YEAR, "2025");
      assertThat(year.start()).isEqualTo(D(2025, 1));
      assertThat(year.end()).isEqualTo(D(2026, 1));
    }

    @Test
    void 키는_한국_시간_기준이다() {
      // UTC로는 12월 2일 15:30이지만 한국 시간으로 12월 3일 0:30
      assertThat(periodKey(PeriodUnit.DAY, Instant.parse("2026-12-02T15:30:00Z")))
          .isEqualTo("2026-12-03");
    }

    @Test
    void 형식이_틀리거나_없는_날짜는_null() {
      assertThat(parsePeriod(PeriodUnit.DAY, "2026-02-30")).isNull();
      assertThat(parsePeriod(PeriodUnit.MONTH, "2026-13")).isNull();
      assertThat(parsePeriod(PeriodUnit.DAY, "2026-12")).isNull();
      assertThat(parsePeriod(PeriodUnit.YEAR, "abc")).isNull();
    }

    @Test
    void 설치일_이전에_끝나거나_아직_시작하지_않은_기간은_조회할_수_없다() {
      var installed = LocalDate.of(2023, 4, 1);
      assertThat(checkPeriod(parsePeriod(PeriodUnit.MONTH, "2023-03"), installed, NOW))
          .isEqualTo(PeriodCheck.BEFORE_INSTALL);
      assertThat(checkPeriod(parsePeriod(PeriodUnit.YEAR, "2023"), installed, NOW))
          .isEqualTo(PeriodCheck.OK);
      assertThat(checkPeriod(parsePeriod(PeriodUnit.DAY, "2026-12-04"), installed, NOW))
          .isEqualTo(PeriodCheck.FUTURE);
      assertThat(checkPeriod(parsePeriod(PeriodUnit.DAY, "2026-12-03"), installed, NOW))
          .isEqualTo(PeriodCheck.OK);
      assertThat(checkPeriod(null, installed, NOW)).isEqualTo(PeriodCheck.INVALID);
    }

    @Test
    void 진행_중인_기간은_조회_시점까지_집계한다() {
      assertThat(periodUntil(parsePeriod(PeriodUnit.MONTH, "2026-12"), NOW))
          .isEqualTo(new Until(NOW, true));
      assertThat(periodUntil(parsePeriod(PeriodUnit.MONTH, "2026-11"), NOW))
          .isEqualTo(new Until(D(2026, 12), false));
    }
  }

  @Nested
  class 비교_기간_PMON_005_PMON_012 {

    @Test
    void 일간은_전일_진행_중이면_전일_같은_시각까지() {
      var p = parsePeriod(PeriodUnit.DAY, "2026-12-03");
      assertThat(comparisonPeriod(p, NOW))
          .isEqualTo(new Range(D(2026, 12, 2), D(2026, 12, 2, 10, 45)));
      var past = parsePeriod(PeriodUnit.DAY, "2026-12-01");
      assertThat(comparisonPeriod(past, past.end()))
          .isEqualTo(new Range(D(2026, 11, 30), D(2026, 12, 1)));
    }

    @Test
    void 월간은_전년_동월_년간은_전년_같은_기간() {
      var m = parsePeriod(PeriodUnit.MONTH, "2026-12");
      assertThat(comparisonPeriod(m, NOW))
          .isEqualTo(new Range(D(2025, 12), D(2025, 12, 3, 10, 45)));
      var y = parsePeriod(PeriodUnit.YEAR, "2025");
      assertThat(comparisonPeriod(y, y.end())).isEqualTo(new Range(D(2024, 1), D(2025, 1)));
    }

    @Test
    void 증감률_비교_값이_없거나_0이면_null() {
      assertThat(changePercent(4664.2, 4388.6)).isCloseTo(6.2798, within(1e-3));
      assertThat(changePercent(10, 0.0)).isNull();
      assertThat(changePercent(10, null)).isNull();
    }
  }

  @Nested
  class 일_평균_발전량_PMON_007 {

    final LocalDate installed = LocalDate.of(2023, 4, 1);

    @Test
    void 끝난_월은_그_달의_일수() {
      assertThat(averageRange(parsePeriod(PeriodUnit.MONTH, "2026-11"), installed, NOW).days())
          .isEqualTo(30);
      assertThat(averageRange(parsePeriod(PeriodUnit.YEAR, "2024"), installed, NOW).days())
          .isEqualTo(366);
    }

    @Test
    void 진행_중인_기간은_전일까지() {
      assertThat(averageRange(parsePeriod(PeriodUnit.MONTH, "2026-12"), installed, NOW))
          .isEqualTo(new AverageRange(D(2026, 12, 1), D(2026, 12, 3), 2));
      assertThat(averageRange(parsePeriod(PeriodUnit.YEAR, "2026"), installed, NOW).days())
          .isEqualTo(336);
    }

    @Test
    void 설치한_해는_설치일부터() {
      assertThat(averageRange(parsePeriod(PeriodUnit.YEAR, "2023"), installed, NOW).days())
          .isEqualTo(275);
    }

    @Test
    void 대상_일수가_0이면_매월_1일_값이_없다() {
      var first = D(2026, 12, 1, 9, 0);
      assertThat(averageRange(parsePeriod(PeriodUnit.MONTH, "2026-12"), installed, first).days())
          .isZero();
      assertThat(dailyAverage(100, 0)).isNull();
      assertThat(dailyAverage(81452.4, 30)).isCloseTo(2715.08, within(1e-2));
    }
  }

  @Nested
  class 가동률_PMON_013 {

    static AvailabilitySlot slot(double irr, boolean running, boolean commOk) {
      return new AvailabilitySlot(irr, running, commOk);
    }

    static AvailabilitySlot slot(double irr, boolean running) {
      return slot(irr, running, true);
    }

    @Test
    void 일사량_50_이상인_시간_중_운전한_비율() {
      assertThat(
              availabilityPercent(
                  List.of(slot(49, false), slot(50, true), slot(600, true), slot(700, false))))
          .isCloseTo(66.667, within(1e-2));
    }

    @Test
    void 통신_두절_구간은_제외한다() {
      assertThat(
              availabilityPercent(
                  List.of(slot(600, true), slot(600, false, false), slot(600, false, false))))
          .isEqualTo(100);
    }

    @Test
    void 발전_가능_시간이_없으면_null() {
      assertThat(availabilityPercent(List.of(slot(10, false)))).isNull();
      assertThat(availabilityPercent(List.of())).isNull();
    }
  }

  @Nested
  class 이력_조회_기간_HIS_001 {

    @Test
    void 시작일_0시부터_종료일_다음_날_0시_전까지() {
      assertThat(parseDateRange("2026-11-04", "2026-12-03").range())
          .isEqualTo(new Range(D(2026, 11, 4), D(2026, 12, 4)));
    }

    @Test
    void 형식이_틀리거나_시작이_늦으면_INVALID_1년을_넘으면_TOO_LONG() {
      assertThat(parseDateRange("2026-12-04", "2026-12-03").error())
          .isEqualTo(DateRangeError.INVALID);
      assertThat(parseDateRange("2026-12", "2026-12-03").error()).isEqualTo(DateRangeError.INVALID);
      // 2025-12-03 ~ 2026-12-03은 366일
      assertThat(parseDateRange("2025-12-03", "2026-12-03").range())
          .isEqualTo(new Range(D(2025, 12, 3), D(2026, 12, 4)));
      assertThat(parseDateRange("2025-12-02", "2026-12-03").error())
          .isEqualTo(DateRangeError.TOO_LONG);
    }
  }
}
