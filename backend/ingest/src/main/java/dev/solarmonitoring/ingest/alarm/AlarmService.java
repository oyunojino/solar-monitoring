package dev.solarmonitoring.ingest.alarm;

import dev.solarmonitoring.domain.alarm.AlarmEvent;
import dev.solarmonitoring.domain.alarm.AlarmMessage;
import dev.solarmonitoring.domain.alarm.AlarmRules;
import dev.solarmonitoring.domain.alarm.AlarmState;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.alarm.DetectionRules;
import dev.solarmonitoring.ingest.live.LiveStore;
import dev.solarmonitoring.ingest.reference.ReferenceCache;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

/**
 * 알람 발생·해제 (ALM-001, ALM-004). 진행 중인 알람은 DB의 해제 전 알람 행, 정상으로 돌아온 시각은 Redis에 둔다. 해제 전 같은 알람은 다시 만들지
 * 않는다(DB 고유 인덱스로도 막는다).
 */
@Service
public class AlarmService {

  private static final Logger log = LoggerFactory.getLogger(AlarmService.class);

  private final JdbcTemplate jdbc;
  private final LiveStore live;
  private final ReferenceCache refs;
  private final KafkaTemplate<String, Object> kafka;

  public AlarmService(
      JdbcTemplate jdbc, LiveStore live, ReferenceCache refs, KafkaTemplate<String, Object> kafka) {
    this.jdbc = jdbc;
    this.live = live;
    this.refs = refs;
    this.kafka = kafka;
  }

  private record Active(long id, Instant occurredAt) {}

  /**
   * 관찰 하나를 반영한다.
   *
   * @param deviceId 인버터 알람이면 인버터 ID, 발전소 알람이면 null
   * @param abnormal 이상 여부
   * @param at 관찰 시각(이상이면 발생 시각이 된다)
   * @param detail 발생할 때 남길 내용(계통 이상)
   */
  public synchronized void observe(
      String plantId,
      String deviceId,
      AlarmType type,
      boolean abnormal,
      Instant at,
      String detail) {
    Active active = active(plantId, deviceId, type);
    AlarmState state =
        active == null
            ? AlarmState.IDLE
            : new AlarmState.Active(active.occurredAt(), live.normalSince(active.id()));
    var result = AlarmRules.observe(state, abnormal, at);
    switch (result.event()) {
      case AlarmEvent.Occurred e -> occur(plantId, deviceId, type, e.at(), detail);
      case AlarmEvent.Resolved e -> resolve(active.id(), e.at());
      case null -> {
        if (result.state() instanceof AlarmState.Active a)
          live.setNormalSince(active.id(), a.normalSince());
      }
    }
  }

  private Active active(String plantId, String deviceId, AlarmType type) {
    List<Active> rows =
        jdbc.query(
            """
            select id, occurred_at from alarm
            where plant_id = ? and coalesce(device_id, '') = ? and type = ? and resolved_at is null
            """,
            (rs, i) -> new Active(rs.getLong(1), rs.getTimestamp(2).toInstant()),
            plantId,
            deviceId == null ? "" : deviceId,
            type.code());
    return rows.isEmpty() ? null : rows.getFirst();
  }

  private void occur(String plantId, String deviceId, AlarmType type, Instant at, String detail) {
    var inv = deviceId == null ? null : refs.inverter(deviceId);
    String message = DetectionRules.message(type, inv == null ? deviceId : inv.name(), detail);
    List<Long> ids =
        jdbc.queryForList(
            """
            insert into alarm (plant_id, device_id, type, level, message, detail, occurred_at)
            values (?, ?, ?, ?, ?, ?, ?)
            on conflict (plant_id, coalesce(device_id, ''), type) where resolved_at is null do nothing
            returning id
            """,
            Long.class,
            plantId,
            deviceId,
            type.code(),
            type.level().code(),
            message,
            detail,
            Timestamp.from(at));
    if (ids.isEmpty()) return;
    log.info("알람 발생 {} {} {}", plantId, message, at);
    publish(
        new AlarmMessage(
            AlarmMessage.OCCURRED,
            ids.getFirst(),
            plantId,
            deviceId,
            type.code(),
            type.level().code(),
            message,
            detail,
            at,
            null));
  }

  private void resolve(long id, Instant at) {
    List<AlarmMessage> rows =
        jdbc.query(
            """
            update alarm set resolved_at = greatest(?, occurred_at) where id = ? and resolved_at is null
            returning id, plant_id, device_id, type, level, message, detail, occurred_at, resolved_at
            """,
            (rs, i) ->
                new AlarmMessage(
                    AlarmMessage.RESOLVED,
                    rs.getLong("id"),
                    rs.getString("plant_id"),
                    rs.getString("device_id"),
                    rs.getString("type"),
                    rs.getString("level"),
                    rs.getString("message"),
                    rs.getString("detail"),
                    rs.getTimestamp("occurred_at").toInstant(),
                    rs.getTimestamp("resolved_at").toInstant()),
            Timestamp.from(at),
            id);
    live.setNormalSince(id, null);
    rows.forEach(m -> {
      log.info("알람 해제 {} {} {}", m.plantId(), m.message(), at);
      publish(m);
    });
  }

  private void publish(AlarmMessage m) {
    kafka
        .send(AlarmMessage.TOPIC, m.plantId(), m)
        .whenComplete((r, e) -> {
          if (e != null) log.warn("알람 이벤트 전송 실패 {}: {}", m.alarmId(), e.getMessage());
        });
  }
}
