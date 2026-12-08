package dev.solarmonitoring.ingest.pipeline;

import java.time.Instant;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/**
 * 저장한 과거 채우기 보고 중 가장 이른 구간. 소비가 따라잡으면 그 뒤로 연속 집계를 갱신한다. 서비스를 다시 켜도 잃지 않도록 Redis에 둔다({@code
 * ingest:backfill-from}, epoch ms).
 */
@Component
public class BackfillTracker {

  static final String KEY = "ingest:backfill-from";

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
    redis.execute(
        SET_IF_EARLIER, java.util.List.of(KEY), String.valueOf(intervalStart.toEpochMilli()));
  }

  public Instant peek() {
    String v = redis.opsForValue().get(KEY);
    return v == null ? null : Instant.ofEpochMilli(Long.parseLong(v));
  }

  /** 기억한 구간을 꺼내고 비운다. 없으면 null */
  public Instant take() {
    String v = redis.opsForValue().getAndDelete(KEY);
    return v == null ? null : Instant.ofEpochMilli(Long.parseLong(v));
  }
}
