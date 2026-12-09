package dev.solarmonitoring.api.alarm;

import dev.solarmonitoring.domain.alarm.AlarmMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * 수집 서비스가 보낸 알람 이벤트(alarm-events)를 받아 실시간 알람으로 보낸다. 서버마다 새 그룹으로 읽어, 여러 대를 띄워도 모든 서버가 모든 알람을 받는다. 해제
 * 이벤트는 화면이 쓰지 않아 보내지 않는다.
 */
@Component
public class AlarmEventListener {

  private static final Logger log = LoggerFactory.getLogger(AlarmEventListener.class);

  private final AlarmStreamHub hub;
  private final JsonMapper json;

  public AlarmEventListener(AlarmStreamHub hub, JsonMapper json) {
    this.hub = hub;
    this.json = json;
  }

  @KafkaListener(
      id = "alarm-events",
      topics = AlarmMessage.TOPIC,
      groupId = "api-sse-#{T(java.util.UUID).randomUUID().toString()}")
  public void onMessage(String value) {
    AlarmMessage m;
    try {
      m = json.readValue(value, AlarmMessage.class);
    } catch (JacksonException e) {
      log.warn("읽을 수 없는 알람 이벤트를 건너뜀: {}", e.getOriginalMessage());
      return;
    }
    if (AlarmMessage.OCCURRED.equals(m.event())) hub.publish(m.alarmId());
  }
}
