package dev.solarmonitoring.domain.telemetry;

import java.time.Duration;
import java.time.Instant;

/** RTU 주기통신 수신 판정과 로그 문구 (RTU-002). */
public final class ReceiveRules {

  /** 구간 끝에서 이만큼 지나도 받지 못하면 응답 없음, 이보다 늦게 받으면 지연 수신(자체 설정 값) */
  public static final Duration DELAY_AFTER = Duration.ofMinutes(1);

  /** 재시도 전 첫 시도가 실패한 시각(수신 10초 전) */
  public static final Duration RETRY_GAP = Duration.ofSeconds(10);

  /** RTU 로그 보관 기간 */
  public static final Duration LOG_RETENTION = Duration.ofDays(90);

  public static final String MSG_OK = "정상 수신";
  public static final String MSG_DELAYED = "지연 수신";
  public static final String MSG_DUPLICATE = "중복 데이터 수신 · 저장 제외";
  public static final String MSG_RETRY = "응답 시간초과(재시도)";
  public static final String MSG_NO_RESPONSE = "응답 없음";

  private ReceiveRules() {}

  /** 구간 끝보다 1분 넘게 늦게 받았으면 지연 */
  public static boolean isDelayed(Instant intervalEnd, Instant receivedAt) {
    return receivedAt.isAfter(intervalEnd.plus(DELAY_AFTER));
  }

  /** 응답 시간: 지연이면 구간 끝부터 받은 시각까지, 아니면 RTU가 알린 값 */
  public static int responseMs(Instant intervalEnd, Instant receivedAt, int reported) {
    if (!isDelayed(intervalEnd, receivedAt)) return reported;
    return (int) Math.min(Integer.MAX_VALUE, Duration.between(intervalEnd, receivedAt).toMillis());
  }

  /** 이 구간이 끝나고 응답 없음으로 볼 시각 */
  public static Instant noResponseAt(Instant intervalEnd) {
    return intervalEnd.plus(DELAY_AFTER);
  }

  /** 로그를 남길 만큼 최근인지(보관 기간 안) */
  public static boolean withinRetention(Instant at, Instant now) {
    return !at.isBefore(now.minus(LOG_RETENTION));
  }
}
