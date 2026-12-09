package dev.solarmonitoring.api.mlpe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.api.mlpe.MlpeTrendCalculator.Bucket;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MlpeTrendCalculatorTest {

  static Instant day(String d) {
    return LocalDate.parse(d).atStartOfDay(Kst.ZONE).toInstant();
  }

  @Test
  void 월간_추이는_설치_전과_아직_오지_않은_날은_null_계측_없는_날은_0() {
    var period = PeriodRules.parsePeriod(PeriodUnit.MONTH, "2026-03");
    Instant until = day("2026-03-12").plusSeconds(3600);
    var buckets =
        Map.of(
            day("2026-03-10"), new Bucket(day("2026-03-10"), 1200, 330, 1000, 1100),
            day("2026-03-12"), new Bucket(day("2026-03-12"), 600, 200, 1300, 1350));
    var points =
        MlpeTrendCalculator.periodPoints(period, until, LocalDate.of(2026, 3, 5), buckets, null);

    assertThat(points).hasSize(31);
    assertThat(points.get(3).actualKwh()).isNull(); // 3/4 설치 전
    assertThat(points.get(4).actualKwh()).isZero(); // 3/5 계측 없음
    // 3/10: 앞 값이 없으면 구간 첫 값부터
    assertThat(points.get(9).actualKwh()).isCloseTo(0.1, within(1e-9));
    assertThat(points.get(9).energyKwh()).isCloseTo(0.1, within(1e-9)); // 1200W × 5분
    assertThat(points.get(9).maxW()).isEqualTo(330);
    // 3/12: 앞 구간 마지막 값(1100)부터
    assertThat(points.get(11).actualKwh()).isCloseTo(0.25, within(1e-9));
    assertThat(points.get(12).actualKwh()).isNull(); // 아직 오지 않음
  }

  @Test
  void 실시간_추이는_계측마다_앞_값과의_차이() {
    Instant t = Instant.parse("2026-03-10T01:00:00Z");
    var points =
        MlpeTrendCalculator.realtimePoints(
            List.of(
                new Bucket(t, 600, 620, 2000, 2000),
                new Bucket(t.plusSeconds(300), 300, 320, 2050, 2050)),
            1990.0);
    assertThat(points.get(0).actualKwh()).isCloseTo(0.01, within(1e-9));
    assertThat(points.get(1).actualKwh()).isCloseTo(0.05, within(1e-9));
    assertThat(points.get(1).energyKwh()).isCloseTo(0.025, within(1e-9));
    assertThat(points.get(1).start()).isEqualTo(t.plusSeconds(300));
  }

  @Test
  void 계량값이_줄면_실발전량은_0() {
    assertThat(MlpeTrendCalculator.actualKwh(2000.0, 0, 1500)).isZero();
  }
}
