package dev.solarmonitoring.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

@SpringBootTest(
    properties = {
      "spring.kafka.consumer.group-id=simulator-test",
      "spring.kafka.consumer.auto-offset-reset=earliest"
    })
@AutoConfigureMockMvc
@Import({TestcontainersConfig.class, SimulatorApplicationTests.Echo.class})
class SimulatorApplicationTests {

  static final String TOPIC = "connection-check";

  @Autowired MockMvcTester mvc;
  @Autowired KafkaTemplate<String, String> kafka;
  @Autowired Echo echo;

  @Test
  void 헬스체크가_UP이다() {
    assertThat(mvc.get().uri("/actuator/health"))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.status")
        .isEqualTo("UP");
  }

  @Test
  void Kafka로_보낸_메시지를_다시_받는다() throws Exception {
    kafka.send(TOPIC, "ping").get(10, TimeUnit.SECONDS);
    assertThat(echo.received.poll(30, TimeUnit.SECONDS)).isEqualTo("ping");
  }

  /** 받은 메시지를 모아 두는 테스트용 리스너. @Import로 빈 등록한다. */
  static class Echo {
    final BlockingQueue<String> received = new LinkedBlockingQueue<>();

    @KafkaListener(topics = TOPIC)
    void listen(String message) {
      received.add(message);
    }
  }
}
