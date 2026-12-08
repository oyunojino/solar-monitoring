package dev.solarmonitoring.simulator;

import dev.solarmonitoring.testsupport.Containers;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

@TestConfiguration(proxyBeanMethods = false)
class TestcontainersConfig {

  @Bean
  @ServiceConnection
  KafkaContainer kafka() {
    return Containers.kafka();
  }

  @Bean
  @ServiceConnection
  PostgreSQLContainer timescaleDb() {
    return Containers.timescaleDb();
  }
}
