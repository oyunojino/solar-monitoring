package dev.solarmonitoring.ingest.config;

import dev.solarmonitoring.domain.alarm.AlarmMessage;
import java.time.Clock;
import java.time.Duration;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
public class IngestConfig {

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  /** 알람 발생·해제 이벤트 토픽. API가 SSE로 화면에 알린다(B8). */
  @Bean
  NewTopic alarmEventsTopic() {
    return TopicBuilder.name(AlarmMessage.TOPIC)
        .partitions(1)
        .config("retention.ms", String.valueOf(Duration.ofDays(3).toMillis()))
        .build();
  }
}
