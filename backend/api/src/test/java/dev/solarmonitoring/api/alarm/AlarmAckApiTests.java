package dev.solarmonitoring.api.alarm;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.json.JsonMapper;

/** 바람골(운영자 담당)과 노을(운영자 담당 아님)에 알람을 넣고 확인한다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AlarmAckApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String operator;
  String customer;

  String login(String id) {
    MvcTestResult r =
        mvc.post()
            .uri("/api/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"loginId\":\"%s\",\"password\":\"demo1234\"}".formatted(id))
            .exchange();
    return JsonMapper.shared()
        .readTree(r.getResponse().getContentAsByteArray())
        .get("accessToken")
        .asString();
  }

  MvcTestResult ack(Object id, String token, String body) {
    var req =
        mvc.post()
            .uri("/api/alarms/" + id + "/ack")
            .header("Authorization", "Bearer " + token)
            .contentType(MediaType.APPLICATION_JSON);
    return (body == null ? req : req.content(body)).exchange();
  }

  long alarm(String plant, String device, String type) {
    return jdbc.queryForObject(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at, resolved_at)
        values (?, ?, ?, 'warning', '테스트 알람', now() - interval '1 hour', now())
        returning id
        """,
        Long.class,
        plant,
        device,
        type);
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
  }

  @Test
  void 확인하면_확인자와_조치_내용이_기록된다() {
    long id = alarm("p-baramgol", "INV-026", "comm_loss");
    var r = ack(id, operator, "{\"memo\":\"  현장 점검 후 복구  \"}");
    assertThat(r).hasStatusOk();
    var json = assertThat(r).bodyJson();
    json.extractingPath("$.id").isEqualTo(String.valueOf(id));
    json.extractingPath("$.acknowledged").isEqualTo(true);
    json.extractingPath("$.ack.by").isEqualTo("이운영");
    json.extractingPath("$.ack.memo").isEqualTo("현장 점검 후 복구");
    json.extractingPath("$.inverterName").isEqualTo("INV-01");
    assertThat(jdbc.queryForObject("select ack_by from alarm where id = ?", String.class, id))
        .isEqualTo("u-operator");

    assertThat(ack(id, admin, "{\"memo\":\"다시\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("ALREADY_ACKNOWLEDGED");
  }

  @Test
  void 조치_내용이_없거나_500자를_넘으면_400() {
    long id = alarm("p-baramgol", "INV-027", "comm_loss");
    for (String body :
        List.of("{\"memo\":\"   \"}", "{}", "{\"memo\":\"" + "가".repeat(501) + "\"}")) {
      assertThat(ack(id, admin, body))
          .hasStatus(400)
          .bodyJson()
          .extractingPath("$.code")
          .isEqualTo("INVALID_MEMO");
    }
    assertThat(ack(id, admin, null)).hasStatus(400);
    assertThat(ack(id, admin, "{\"memo\":\"" + "가".repeat(500) + "\"}")).hasStatusOk();
  }

  @Test
  void 권한과_없는_알람() {
    long noeul = alarm("p-noeul", "INV-034", "comm_loss");
    assertThat(ack(noeul, operator, "{\"memo\":\"확인\"}")).hasStatus(403);
    long baramgol = alarm("p-baramgol", "INV-028", "comm_loss");
    assertThat(ack(baramgol, customer, "{\"memo\":\"확인\"}")).hasStatus(403);
    assertThat(ack(999_999_999L, admin, "{\"memo\":\"확인\"}"))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("ALARM_NOT_FOUND");
    assertThat(ack("abc", admin, "{\"memo\":\"확인\"}")).hasStatus(404);
    // 관리자는 지금 고른 사업자가 아니어도 볼 수 있는 발전소면 확인한다.
    long narae = alarm("p-pureundeul", null, "grid_fault");
    assertThat(ack(narae, admin, "{\"memo\":\"확인\"}")).hasStatusOk();
  }

  @Test
  void 동시에_확인하면_한_명만_기록된다() throws Exception {
    long id = alarm("p-baramgol", "INV-029", "comm_loss");
    List<Callable<Integer>> calls = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      String token = i % 2 == 0 ? admin : operator;
      calls.add(() -> ack(id, token, "{\"memo\":\"동시 확인\"}").getResponse().getStatus());
    }
    List<Integer> statuses = new ArrayList<>();
    try (var pool = Executors.newFixedThreadPool(8)) {
      for (var f : pool.invokeAll(calls)) statuses.add(f.get());
    }
    assertThat(statuses).containsOnly(200, 409);
    assertThat(statuses.stream().filter(s -> s == 200)).hasSize(1);
  }
}
