package dev.solarmonitoring.testsupport;

import org.testcontainers.containers.GenericContainer;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** 테스트용 컨테이너. 이미지는 compose.yaml과 같은 버전을 쓴다. */
public final class Containers {

  public static final String TIMESCALEDB_IMAGE = "timescale/timescaledb:2.32.2-pg17";
  public static final String REDIS_IMAGE = "redis:8.12-alpine";
  public static final String KAFKA_IMAGE = "apache/kafka:4.3.2";

  private Containers() {}

  public static PostgreSQLContainer timescaleDb() {
    return new PostgreSQLContainer(
        DockerImageName.parse(TIMESCALEDB_IMAGE).asCompatibleSubstituteFor("postgres"));
  }

  public static GenericContainer<?> redis() {
    return new GenericContainer<>(DockerImageName.parse(REDIS_IMAGE)).withExposedPorts(6379);
  }

  public static KafkaContainer kafka() {
    return new KafkaContainer(DockerImageName.parse(KAFKA_IMAGE));
  }
}
