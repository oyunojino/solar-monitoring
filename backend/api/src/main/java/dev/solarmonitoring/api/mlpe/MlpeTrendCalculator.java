package dev.solarmonitoring.api.mlpe;

import dev.solarmonitoring.api.mlpe.MlpeViews.TrendPoint;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.mlpe.MlpeRules;
import dev.solarmonitoring.domain.period.Period;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 모듈 추이 계산 (MLPE-003·006). 프론트 가짜 API(mocks/data/mlpe.ts의 mlpeTrend)와 같은 구간을 쓴다.
 *
 * <ul>
 *   <li>실발전량: 누적 전력량의 구간 차이. 구간 시작 값은 앞 구간의 마지막 값(없으면 기간 전 마지막 값, 그것도 없으면 구간 첫 값)
 *   <li>발전량: 5분 평균 출력의 시간 적분
 *   <li>최대출력: 구간 순간 최대출력의 최대(없으면 5분 평균 출력)
 * </ul>
 */
public final class MlpeTrendCalculator {

  static final double INTERVAL_MIN = 5;

  private MlpeTrendCalculator() {}

  /**
   * 구간 집계. 계측이 없는 구간은 넘기지 않는다.
   *
   * @param powerSumW 5분 평균 출력 합
   * @param firstWh 구간 첫 누적 전력량
   * @param lastWh 구간 마지막 누적 전력량
   */
  public record Bucket(
      Instant start, double powerSumW, double maxW, double firstWh, double lastWh) {}

  /** 실발전량: 시작 값(없으면 첫 값)과 끝 값의 차이 */
  public static double actualKwh(Double startWh, double firstWh, double lastWh) {
    return MlpeRules.meterDeltaKwh(startWh != null ? startWh : firstWh, lastWh);
  }

  /** 5분 계측들의 발전량 */
  public static double energyKwh(double powerSumW) {
    return MlpeRules.integrateEnergyKwh(List.of(powerSumW), INTERVAL_MIN);
  }

  /** 기간 추이. 아직 오지 않았거나 설치 전 구간은 null, 계측이 없는 구간은 0 */
  public static List<TrendPoint> periodPoints(
      Period period,
      Instant until,
      LocalDate installedOn,
      Map<Instant, Bucket> buckets,
      Double baseWh) {
    Instant installed = installedOn.atStartOfDay(Kst.ZONE).toInstant();
    List<Instant> starts = bucketStarts(period);
    List<TrendPoint> points = new ArrayList<>();
    Double prevWh = baseWh;
    for (int i = 0; i < starts.size(); i++) {
      Instant bStart = starts.get(i);
      Instant bEnd = i + 1 < starts.size() ? starts.get(i + 1) : period.end();
      if (!bStart.isBefore(until) || !bEnd.isAfter(installed)) {
        points.add(new TrendPoint(bStart, null, null, null));
        continue;
      }
      Bucket b = buckets.get(bStart);
      if (b == null) {
        points.add(new TrendPoint(bStart, 0.0, 0.0, 0.0));
        continue;
      }
      points.add(
          new TrendPoint(
              bStart,
              actualKwh(prevWh, b.firstWh(), b.lastWh()),
              energyKwh(b.powerSumW()),
              b.maxW()));
      prevWh = b.lastWh();
    }
    return points;
  }

  /** 오늘 5분 추이. 계측마다 한 점 */
  public static List<TrendPoint> realtimePoints(List<Bucket> readings, Double baseWh) {
    List<TrendPoint> points = new ArrayList<>();
    Double prevWh = baseWh;
    for (Bucket r : readings) {
      points.add(
          new TrendPoint(
              r.start(),
              actualKwh(prevWh, r.firstWh(), r.lastWh()),
              energyKwh(r.powerSumW()),
              r.maxW()));
      prevWh = r.lastWh();
    }
    return points;
  }

  /** 막대 구간 시작: 일간은 시, 월간은 일, 년간은 월 */
  static List<Instant> bucketStarts(Period period) {
    List<Instant> starts = new ArrayList<>();
    ZonedDateTime end = period.end().atZone(Kst.ZONE);
    for (ZonedDateTime d = period.start().atZone(Kst.ZONE); d.isBefore(end); ) {
      starts.add(d.toInstant());
      d =
          switch (period.unit()) {
            case DAY -> d.plusHours(1);
            case MONTH -> d.plusDays(1);
            case YEAR -> d.plusMonths(1);
          };
    }
    return starts;
  }
}
