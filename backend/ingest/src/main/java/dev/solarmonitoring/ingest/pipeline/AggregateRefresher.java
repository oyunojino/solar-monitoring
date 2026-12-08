package dev.solarmonitoring.ingest.pipeline;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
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
}
