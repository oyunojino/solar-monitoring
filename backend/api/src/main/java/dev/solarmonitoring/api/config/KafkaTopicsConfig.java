package dev.solarmonitoring.api.config;

import dev.solarmonitoring.domain.alarm.AlarmMessage;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

/** API가 읽는 토픽. 수집 서비스보다 먼저 떠도 구독할 수 있게 같은 구성으로 선언한다. */
@Configuration(proxyBeanMethods = false)
public class KafkaTopicsConfig {

  @Bean
  NewTopic alarmEventsTopic() {
    return TopicBuilder.name(AlarmMessage.TOPIC)
        .partitions(AlarmMessage.PARTITIONS)
        .config("retention.ms", String.valueOf(AlarmMessage.RETENTION.toMillis()))
        .build();
  }
}
