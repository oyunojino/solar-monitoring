package dev.solarmonitoring.api.alarm;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import dev.solarmonitoring.domain.alarm.AlarmMessage;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import tools.jackson.databind.json.JsonMapper;

/** 실제 서버를 띄워 스트림을 읽고, alarm-events로 알람 이벤트를 보낸다. */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AlarmStreamTests {

  @LocalServerPort int port;
  @Autowired JdbcTemplate jdbc;
  @Autowired KafkaTemplate<Object, Object> kafka;
  @Autowired KafkaListenerEndpointRegistry registry;
  @Autowired JwtEncoder encoder;
  @Autowired JsonMapper json;

  final HttpClient http = HttpClient.newHttpClient();
  final List<Stream<String>> open = new ArrayList<>();

  String admin;
  String operator;
  String customer;

  @BeforeAll
  void setUp() throws Exception {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    // 시작한 뒤의 알람부터 읽으므로 구독이 잡힌 뒤에 보낸다.
    var container = registry.getListenerContainer("alarm-events");
    for (int i = 0; i < 100; i++) {
      var assigned = container.getAssignedPartitions();
      if (assigned != null && !assigned.isEmpty()) break;
      Thread.sleep(200);
    }
    assertThat(container.getAssignedPartitions()).isNotEmpty();
  }

  @AfterEach
  void close() {
    open.forEach(Stream::close);
    open.clear();
  }

  String login(String id) throws Exception {
    var res =
        http.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/auth/login"))
                .header("Content-Type", "application/json")
                .POST(
                    HttpRequest.BodyPublishers.ofString(
                        "{\"loginId\":\"%s\",\"password\":\"demo1234\"}".formatted(id)))
                .build(),
            HttpResponse.BodyHandlers.ofString());
    return json.readTree(res.body()).get("accessToken").asString();
  }

  /** 스트림을 열고 줄을 큐로 받는다. */
  record Opened(int status, BlockingQueue<String> lines) {}

  Opened stream(String token, String businessId, String lastEventId) throws Exception {
    var req =
        HttpRequest.newBuilder(
                URI.create(
                    "http://localhost:" + port + "/api/alarms/stream?businessId=" + businessId))
            .header("Accept", "text/event-stream");
    if (token != null) req.header("Authorization", "Bearer " + token);
    if (lastEventId != null) req.header("Last-Event-ID", lastEventId);
    var res = http.send(req.build(), HttpResponse.BodyHandlers.ofLines());
    BlockingQueue<String> lines = new LinkedBlockingQueue<>();
    Stream<String> body = res.body();
    open.add(body);
    Thread.ofVirtual()
        .start(() -> {
          try {
            body.forEach(lines::add);
          } catch (RuntimeException e) {
            // 닫힘
          }
          lines.add("<closed>");
        });
    return new Opened(res.statusCode(), lines);
  }

  /** 다음 alarm 이벤트의 id(없으면 null) */
  static String nextAlarmId(BlockingQueue<String> lines, long seconds) throws InterruptedException {
    long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds);
    String id = null;
    boolean alarm = false;
    while (System.nanoTime() < until) {
      String line = lines.poll(200, TimeUnit.MILLISECONDS);
      if (line == null) continue;
      if (line.equals("<closed>")) return null;
      if (line.startsWith("id:")) id = line.substring(3).strip();
      if (line.equals("event:alarm") || line.equals("event: alarm")) alarm = true;
      if (line.startsWith("data:") && alarm) return id;
      if (line.isEmpty()) {
        id = null;
        alarm = false;
      }
    }
    return null;
  }

  long insertAlarm(String plant, String device) {
    return jdbc.queryForObject(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at, resolved_at)
        values (?, ?, 'comm_loss', 'warning', '스트림 테스트', now(), now()) returning id
        """,
        Long.class,
        plant,
        device);
  }

  void publish(long id, String plant, String event) {
    var m =
        new AlarmMessage(
            event, id, plant, null, "comm_loss", "warning", "스트림 테스트", null, Instant.now(), null);
    kafka.send(AlarmMessage.TOPIC, plant, json.writeValueAsString(m));
  }

  @Test
  void 볼_수_있는_발전소의_새_알람만_받는다() throws Exception {
    var s = stream(operator, "biz-gaon", null);
    assertThat(s.status()).isEqualTo(200);
    assertThat(s.lines().poll(5, TimeUnit.SECONDS)).startsWith("retry:");

    long noeul = insertAlarm("p-noeul", "INV-035"); // 운영자 담당 아님
    long haessal2 = insertAlarm("p-haessal2", "INV-011");
    long resolved = insertAlarm("p-haessal2", "INV-012");
    publish(noeul, "p-noeul", AlarmMessage.OCCURRED);
    publish(resolved, "p-haessal2", AlarmMessage.RESOLVED); // 해제는 보내지 않는다
    publish(haessal2, "p-haessal2", AlarmMessage.OCCURRED);
    assertThat(nextAlarmId(s.lines(), 10)).isEqualTo(String.valueOf(haessal2));
  }

  @Test
  void 다시_연결하면_놓친_알람을_먼저_보낸다() throws Exception {
    long before = insertAlarm("p-haessal2", "INV-013");
    long missed1 = insertAlarm("p-haessal2", "INV-014");
    insertAlarm("p-noeul", "INV-036"); // 볼 수 없음
    long missed2 = insertAlarm("p-deulnyeok", "INV-016");
    var s = stream(operator, "biz-gaon", String.valueOf(before));
    assertThat(nextAlarmId(s.lines(), 5)).isEqualTo(String.valueOf(missed1));
    assertThat(nextAlarmId(s.lines(), 5)).isEqualTo(String.valueOf(missed2));
  }

  @Test
  void 권한이_없으면_403_로그인하지_않으면_401() throws Exception {
    var forbidden = stream(customer, "biz-gaon", null);
    assertThat(forbidden.status()).isEqualTo(403);
    assertThat(forbidden.lines().poll(5, TimeUnit.SECONDS)).contains("\"code\":\"FORBIDDEN\"");
    assertThat(stream(null, "biz-gaon", null).status()).isEqualTo(401);
    assertThat(stream(admin, "biz-narae", null).status()).isEqualTo(200);
  }

  @Test
  void 액세스_토큰이_만료되면_연결을_닫는다() throws Exception {
    Instant now = Instant.now();
    var claims =
        JwtClaimsSet.builder()
            .issuer("solar-monitoring")
            .subject("u-operator")
            .claim("role", "operator")
            .issuedAt(now)
            .expiresAt(now.plusSeconds(2))
            .build();
    String token =
        encoder
            .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
            .getTokenValue();
    var s = stream(token, "biz-gaon", null);
    assertThat(s.status()).isEqualTo(200);
    String last = null;
    long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    while (System.nanoTime() < until) {
      String line = s.lines().poll(200, TimeUnit.MILLISECONDS);
      if (line == null) continue;
      last = line;
      if (line.equals("<closed>")) break;
    }
    assertThat(last).isEqualTo("<closed>");
  }
}
