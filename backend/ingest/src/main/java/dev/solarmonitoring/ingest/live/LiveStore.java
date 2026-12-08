package dev.solarmonitoring.ingest.live;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.data.redis.connection.ReturnType;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * Redis에 두는 실시간 값.
 *
 * <ul>
 *   <li>{@code latest:{kind}:{id}} 해시: t(구간 시작 ms), v(JSON). 더 최근 구간일 때만 바꾼다. kind는 inverter,
 *       sensor, mlpe(발전소), weather(발전소)
 *   <li>{@code recv:rtu:{rtuId}}, {@code recv:dev:{deviceId}} 정렬 집합: 최근 수신 5건. 멤버는 구간 시작, 점수는 수신 시각
 *   <li>{@code rtu:last-slot:{rtuId}}: 처리한 마지막 구간 끝(응답 없음 판정)
 *   <li>{@code lowgen:{deviceId}}: 발전 저하 연속 구간 수
 *   <li>{@code alarm:normal:{alarmId}}: 알람이 정상으로 돌아온 시각
 * </ul>
 */
@Component
public class LiveStore {

  /** 통신 판정에 쓰는 최근 수신 건수 */
  static final int RECEIVED_KEEP = 5;

  /** 해시의 t보다 새 값일 때만 t, v를 바꾼다. */
  private static final byte[] SET_IF_NEWER =
      """
      local t = redis.call('HGET', KEYS[1], 't')
      if (not t) or tonumber(ARGV[1]) > tonumber(t) then
        redis.call('HSET', KEYS[1], 't', ARGV[1], 'v', ARGV[2])
        return 1
      end
      return 0
      """
          .getBytes(StandardCharsets.UTF_8);

  private final StringRedisTemplate redis;

  public LiveStore(StringRedisTemplate redis) {
    this.redis = redis;
  }

  private static byte[] b(String s) {
    return s.getBytes(StandardCharsets.UTF_8);
  }

  public static String latestKey(String kind, String id) {
    return "latest:" + kind + ":" + id;
  }

  public static String rtuReceivedKey(String rtuId) {
    return "recv:rtu:" + rtuId;
  }

  public static String deviceReceivedKey(String deviceId) {
    return "recv:dev:" + deviceId;
  }

  /** 최신값 한 건(키, 구간 시작, JSON) */
  public record Latest(String key, Instant time, String json) {}

  /** 수신 한 건(키, 구간 시작, 수신 시각) */
  public record Received(String key, Instant interval, Instant receivedAt) {}

  /** 최신값, 수신 기록, RTU 마지막 구간을 한 번에(파이프라인) 반영한다. */
  public void write(List<Latest> latest, List<Received> received, Map<String, Instant> lastSlots) {
    redis.executePipelined(
        (RedisCallback<Object>)
            con -> {
              for (Latest l : latest) {
                con.scriptingCommands()
                    .eval(
                        SET_IF_NEWER,
                        ReturnType.INTEGER,
                        1,
                        b(l.key()),
                        b(String.valueOf(l.time().toEpochMilli())),
                        b(l.json()));
              }
              for (Received r : received) {
                con.zSetCommands()
                    .zAdd(
                        b(r.key()),
                        r.receivedAt().toEpochMilli(),
                        b(String.valueOf(r.interval().toEpochMilli())));
              }
              received.stream()
                  .map(Received::key)
                  .distinct()
                  .forEach(k -> con.zSetCommands().zRemRange(b(k), 0, -RECEIVED_KEEP - 1));
              lastSlots.forEach((rtuId, end) ->
                  con.scriptingCommands()
                      .eval(
                          SET_IF_NEWER,
                          ReturnType.INTEGER,
                          1,
                          b("rtu:last-slot:" + rtuId),
                          b(String.valueOf(end.toEpochMilli())),
                          b("")));
              return null;
            });
  }

  /** 최근 수신 시각(최대 5건) */
  public List<Instant> receivedTimes(String key) {
    var set = redis.opsForZSet().rangeWithScores(key, 0, -1);
    List<Instant> times = new ArrayList<>();
    if (set != null) {
      for (var t : set) {
        if (t.getScore() != null) times.add(Instant.ofEpochMilli(t.getScore().longValue()));
      }
    }
    return times;
  }

  /** 처리한 마지막 구간 끝. 보고를 받은 적이 없으면 null */
  public Instant lastSlot(String rtuId) {
    Object t = redis.opsForHash().get("rtu:last-slot:" + rtuId, "t");
    return t == null ? null : Instant.ofEpochMilli(Long.parseLong(t.toString()));
  }

  /** 응답 없음으로 처리한 구간까지 마지막 구간을 옮긴다. */
  public void advanceLastSlot(String rtuId, Instant end) {
    redis.opsForHash().put("rtu:last-slot:" + rtuId, "t", String.valueOf(end.toEpochMilli()));
  }

  public String latestJson(String kind, String id) {
    Object v = redis.opsForHash().get(latestKey(kind, id), "v");
    return v == null ? null : v.toString();
  }

  public int lowCount(String deviceId) {
    String v = redis.opsForValue().get("lowgen:" + deviceId);
    return v == null ? 0 : Integer.parseInt(v);
  }

  public void setLowCount(String deviceId, int count) {
    redis.opsForValue().set("lowgen:" + deviceId, String.valueOf(count));
  }

  public Instant normalSince(long alarmId) {
    String v = redis.opsForValue().get("alarm:normal:" + alarmId);
    return v == null ? null : Instant.ofEpochMilli(Long.parseLong(v));
  }

  public void setNormalSince(long alarmId, Instant at) {
    if (at == null) redis.delete("alarm:normal:" + alarmId);
    else redis.opsForValue().set("alarm:normal:" + alarmId, String.valueOf(at.toEpochMilli()));
  }
}
