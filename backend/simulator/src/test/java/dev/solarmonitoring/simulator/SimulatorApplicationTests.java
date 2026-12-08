package dev.solarmonitoring.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.simulator.engine.SimulatorEngine;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 시드 DB를 읽어 과거 하루 반을 채우고 Kafka 메시지를 확인한다. 시계는 2026-06-01 12:00:12(KST)에 고정, 자동 실행은 끄고 tick()을 직접
 * 부른다.
 */
@SpringBootTest(
    properties = {
      "simulator.enabled=false",
      "simulator.backfill=P1D",
      "spring.kafka.consumer.group-id=simulator-test",
      "spring.kafka.consumer.auto-offset-reset=earliest",
      // 테스트에서만 스키마와 데모 데이터를 넣는다(운영에서는 api가 맡는다).
      "spring.datasource.hikari.read-only=false",
      "spring.flyway.locations=classpath:db/migration,classpath:db/seed"
    })
@AutoConfigureMockMvc
@Import({
  TestcontainersConfig.class,
  SimulatorApplicationTests.FixedClock.class,
  SimulatorApplicationTests.Sink.class
})
class SimulatorApplicationTests {

  static final Instant NOW = Instant.parse("2026-06-01T03:00:12Z");

  @Autowired MockMvcTester mvc;
  @Autowired SimulatorEngine engine;
  @Autowired Sink sink;

  @Test
  void 헬스체크가_UP이다() {
    assertThat(mvc.get().uri("/actuator/health"))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.status")
        .isEqualTo("UP");
  }

  @Test
  void 시드_발전소의_과거_데이터를_채우고_RTU_보고를_보낸다() throws Exception {
    int sent = 0;
    for (int i = 0; i < 10; i++) sent += engine.tick();
    assertThat(engine.tick()).isZero();
    // 발전소 10곳 × (어제 288 + 오늘 144). 솔마루는 시작 120분 전(10:00:12)부터 통신 두절이라 10:00 구간까지
    assertThat(sent).isEqualTo(9 * 432 + 408);

    List<JsonNode> all = new ArrayList<>();
    while (all.size() < sent) {
      String m = sink.received.poll(30, TimeUnit.SECONDS);
      assertThat(m).as("받은 메시지 %d개", all.size()).isNotNull();
      all.add(JsonMapper.shared().readTree(m));
    }
    Map<String, Long> perPlant =
        all.stream()
            .collect(
                Collectors.groupingBy(n -> n.get("plantId").asString(), Collectors.counting()));
    assertThat(perPlant)
        .hasSize(10)
        .containsEntry("p-haessal1", 432L)
        .containsEntry("p-solmaru", 408L);

    Map<String, JsonNode> latest =
        all.stream()
            .filter(n -> n.get("intervalEnd").asString().equals("2026-06-01T03:00:00Z"))
            .collect(Collectors.toMap(n -> n.get("plantId").asString(), Function.identity()));
    JsonNode h = latest.get("p-haessal1");
    assertThat(h.get("rtuId").asString()).isEqualTo("rtu-p-haessal1");
    assertThat(h.get("intervalStart").asString()).isEqualTo("2026-06-01T02:55:00Z");
    assertThat(h.get("sentAt").asString()).isEqualTo("2026-06-01T03:00:12Z");
    assertThat(h.get("backfill").asBoolean()).isFalse();
    assertThat(h.get("inverters")).hasSize(10);
    JsonNode inv = h.get("inverters").get(0);
    assertThat(inv.get("deviceId").asString()).isEqualTo("INV-001");
    assertThat(inv.get("state").asString()).isEqualTo("normal");
    assertThat(inv.get("activeKw").asDouble()).isPositive();
    assertThat(inv.get("totalEnergyKwh").asDouble()).isGreaterThan(100_000);
    assertThat(h.get("sensors").get(0).get("irradianceWm2").asDouble()).isPositive();
    assertThat(h.get("weather").get("condition").asString()).isIn("맑음", "구름많음", "흐림", "비");

    // 들녘 INV-03은 시작 65분 전부터 두절이라 최근 보고에서 빠진다.
    assertThat(latest.get("p-deulnyeok").get("inverters")).hasSize(9);
    // MLPE 발전소는 모듈 48개
    assertThat(latest.get("p-haessal2").get("mlpe")).hasSize(48);
    // 정전 발전소는 출력 0
    assertThat(latest.get("p-baramgol").get("inverters").get(0).get("activeKw").asDouble())
        .isZero();
    // 어제 보고는 과거 채우기
    assertThat(all.getFirst().get("backfill").asBoolean()).isTrue();
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class FixedClock {
    @Bean
    @Primary
    Clock fixedClock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  /** telemetry 메시지를 모아 두는 테스트용 리스너 */
  static class Sink {
    final BlockingQueue<String> received = new LinkedBlockingQueue<>();

    @KafkaListener(topics = "telemetry")
    void listen(String message) {
      received.add(message);
    }
  }
}
