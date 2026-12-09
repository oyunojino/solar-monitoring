package dev.solarmonitoring.domain.alarm;

import java.time.Instant;

/**
 * 알람 발생·해제 이벤트 (Kafka 토픽 alarm-events, 키는 발전소 ID). 수집 서비스가 보내고 API가 SSE로 화면에 알린다.
 *
 * @param event occurred 또는 resolved
 * @param deviceId 인버터 알람이면 인버터 ID, 발전소 알람이면 null
 * @param type comm_loss, grid_fault, inverter_fault, low_generation
 * @param level critical, warning, info
 */
public record AlarmMessage(
    String event,
    long alarmId,
    String plantId,
    String deviceId,
    String type,
    String level,
    String message,
    String detail,
    Instant occurredAt,
    Instant resolvedAt) {

  public static final String TOPIC = "alarm-events";

  /** 토픽 구성. 수집 서비스와 API가 같은 값으로 토픽을 선언한다. */
  public static final int PARTITIONS = 1;

  public static final java.time.Duration RETENTION = java.time.Duration.ofDays(3);
  public static final String OCCURRED = "occurred";
  public static final String RESOLVED = "resolved";
}
