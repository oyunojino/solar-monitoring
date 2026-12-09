package dev.solarmonitoring.ingest.pipeline;

import java.time.Instant;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/**
 * 소비가 따라잡은 뒤 다시 계산할 구간의 시작을 기억한다. 서비스를 다시 켜도 잃지 않도록 Redis에 둔다(epoch ms).
 *
 * <ul>
 *   <li>{@code ingest:backfill-from}: 과거 채우기 보고 중 가장 이른 구간. 그 뒤로 연속 집계를 갱신한다.
 *   <li>{@code ingest:stats-from}: 오늘(한국 시간) 이전 날짜의 보고 중 가장 이른 구간. 그 날짜부터 전날까지 일별 통계를 다시 계산한다.
 * </ul>
 */
@Component
public class BackfillTracker {

  static final String KEY = "ingest:backfill-from";
  static final String STATS_KEY = "ingest:stats-from";

  /** 더 이른 값일 때만 바꾼다. */
  private static final DefaultRedisScript<Long> SET_IF_EARLIER =
      new DefaultRedisScript<>(
          """
          local v = redis.call('GET', KEYS[1])
          if (not v) or tonumber(ARGV[1]) < tonumber(v) then
            redis.call('SET', KEYS[1], ARGV[1])
          end
          return 0
          """,
          Long.class);

  private final StringRedisTemplate redis;

  public BackfillTracker(StringRedisTemplate redis) {
    this.redis = redis;
  }

  public void record(Instant intervalStart) {
    record(KEY, intervalStart);
  }

  public Instant peek() {
    return peek(KEY);
  }

  /** 기억한 구간을 꺼내고 비운다. 없으면 null */
  public Instant take() {
    return take(KEY);
  }

  public void recordPastDay(Instant intervalStart) {
    record(STATS_KEY, intervalStart);
  }

  public Instant peekPastDay() {
    return peek(STATS_KEY);
  }

  public Instant takePastDay() {
    return take(STATS_KEY);
  }

  private void record(String key, Instant intervalStart) {
    redis.execute(
        SET_IF_EARLIER, java.util.List.of(key), String.valueOf(intervalStart.toEpochMilli()));
  }

  private Instant peek(String key) {
    String v = redis.opsForValue().get(key);
    return v == null ? null : Instant.ofEpochMilli(Long.parseLong(v));
  }

  private Instant take(String key) {
    String v = redis.opsForValue().getAndDelete(key);
    return v == null ? null : Instant.ofEpochMilli(Long.parseLong(v));
  }
}
