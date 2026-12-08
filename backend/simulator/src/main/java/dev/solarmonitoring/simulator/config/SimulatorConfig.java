package dev.solarmonitoring.simulator.config;

import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import java.time.Clock;
import java.time.Duration;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@EnableConfigurationProperties(SimulatorProperties.class)
public class SimulatorConfig {

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  /** RTU 보고 토픽. 키(발전소 ID)별로 순서를 지킨다. 수집 서비스가 쉬어도 3일은 다시 읽을 수 있다. */
  @Bean
  NewTopic telemetryTopic() {
    return TopicBuilder.name(TelemetryReport.TOPIC)
        .partitions(3)
        .config("retention.ms", String.valueOf(Duration.ofDays(3).toMillis()))
        .build();
  }
}
