package dev.solarmonitoring.api.config;

import dev.solarmonitoring.domain.alarm.AlarmMessage;
import dev.solarmonitoring.domain.control.ControlCommand;
import dev.solarmonitoring.domain.control.ControlReply;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

/** API가 읽고 쓰는 토픽. 수집 서비스보다 먼저 떠도 구독할 수 있게 같은 구성으로 선언한다. */
@Configuration(proxyBeanMethods = false)
public class KafkaTopicsConfig {

  @Bean
  NewTopic alarmEventsTopic() {
    return TopicBuilder.name(AlarmMessage.TOPIC)
        .partitions(AlarmMessage.PARTITIONS)
        .config("retention.ms", String.valueOf(AlarmMessage.RETENTION.toMillis()))
        .build();
  }

  @Bean
  NewTopic controlCommandsTopic() {
    return TopicBuilder.name(ControlCommand.TOPIC)
        .partitions(ControlCommand.PARTITIONS)
        .config("retention.ms", String.valueOf(ControlCommand.RETENTION.toMillis()))
        .build();
  }

  @Bean
  NewTopic controlResultsTopic() {
    return TopicBuilder.name(ControlReply.TOPIC)
        .partitions(ControlReply.PARTITIONS)
        .config("retention.ms", String.valueOf(ControlReply.RETENTION.toMillis()))
        .build();
  }
}
