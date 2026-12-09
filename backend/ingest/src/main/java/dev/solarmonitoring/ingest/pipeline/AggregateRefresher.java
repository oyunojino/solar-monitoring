package dev.solarmonitoring.ingest.pipeline;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.period.PeriodRules;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** 과거 채우기로 넣은 기간의 연속 집계를 갱신한다. 자동 갱신 정책은 최근 며칠만 보므로, 그보다 오래된 구간은 직접 갱신해야 시간·일·월 집계에 들어간다. */
@Component
public class AggregateRefresher {

  private static final Logger log = LoggerFactory.getLogger(AggregateRefresher.class);

  /** 시간 → 일 → 월 순서(위 집계가 아래 집계를 읽는다) */
  static final List<String> VIEWS =
      List.of("inverter_hourly", "inverter_daily", "inverter_monthly");

  /** 일·월 버킷이 경계에 걸려 빠지지 않도록 앞으로 넉넉히 잡는다. */
  static final Duration MARGIN = Duration.ofDays(32);

  private final JdbcTemplate jdbc;

  public AggregateRefresher(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** from부터 지금까지 갱신한다. 트랜잭션 밖에서 실행해야 한다. */
  public void refresh(Instant from) {
    Timestamp start = Timestamp.from(from.minus(MARGIN));
    long t0 = System.currentTimeMillis();
    for (String view : VIEWS) {
      jdbc.update(
          "call refresh_continuous_aggregate(?::regclass, ?::timestamptz, null)", view, start);
    }
    log.info("연속 집계 갱신: {}부터 ({} ms)", from, System.currentTimeMillis() - t0);
  }

  /** from이 속한 날짜부터 today 전날까지 일별 통계를 다시 계산한다. 한 번에 한 달씩 나눠 트랜잭션을 짧게 한다. 저장한 인버터 통계 행 수를 돌려준다. */
  public int refreshDayStats(Instant from, LocalDate today) {
    LocalDate day = from.atZone(Kst.ZONE).toLocalDate();
    LocalDate last = today.minusDays(1);
    long t0 = System.currentTimeMillis();
    int rows = 0;
    while (!day.isAfter(last)) {
      LocalDate to = day.plusMonths(1).minusDays(1);
      if (to.isAfter(last)) to = last;
      Integer n =
          jdbc.queryForObject(
              "select refresh_day_stats(?, ?, ?)",
              Integer.class,
              day,
              to,
              PeriodRules.AVAILABILITY_IRRADIANCE_WM2);
      rows += n == null ? 0 : n;
      day = to.plusDays(1);
    }
    log.info(
        "일별 통계 갱신: {}부터 {}까지 ({}행, {} ms)",
        from.atZone(Kst.ZONE).toLocalDate(),
        last,
        rows,
        System.currentTimeMillis() - t0);
    return rows;
  }
}
