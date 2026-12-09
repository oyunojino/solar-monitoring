package dev.solarmonitoring.api.control;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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

/** 강변발전소(biz-narae)를 쓴다. 운영자 담당이 아니고 고객 발전소다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ControlScreenApiTests {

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

  MvcTestResult get(String uri, String token) {
    return mvc.get().uri(uri).header("Authorization", "Bearer " + token).exchange();
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    // INV-053: 최근 90분 계측(5분마다). INV-054: 계측 없음. INV-055: 정지 명령 성공, INV-053: 처리 중 요청
    Instant lastStart = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(360);
    for (int i = 0; i < 18; i++) {
      Instant t = lastStart.minusSeconds(300L * i);
      jdbc.update(
          """
          insert into inverter_measurement values (?, 'INV-053', 'p-gangbyeon', 90, -43.6, 380, 380,
            380, 90, 90, 90, 650, 140, 30, 5000, 7.5, ?)
          """,
          Timestamp.from(t),
          Timestamp.from(t.plusSeconds(312)));
    }
    jdbc.update(
        """
        insert into control_request (plant_id, device_id, requested_by, item, setting, status,
          requested_at, finished_at)
        values ('p-gangbyeon', 'INV-055', 'u-admin', 'inverter_stop', null, 'success',
          now() - interval '1 hour', now() - interval '1 hour'),
          ('p-gangbyeon', 'INV-053', 'u-admin', 'active_power', '{"kind":"percent","value":80}',
          'sending', now(), null)
        """);
  }

  @Test
  void 인버터_운전_현황과_최근_1시간_추이() {
    var r = get("/api/plants/p-gangbyeon/control", admin);
    assertThat(r).hasStatusOk();
    var json = assertThat(r).bodyJson();
    json.extractingPath("$.plant.id").isEqualTo("p-gangbyeon");
    json.extractingPath("$.inverters.length()").isEqualTo(4);
    json.extractingPath("$.inverters[0].id").isEqualTo("INV-053");
    json.extractingPath("$.inverters[0].name").isEqualTo("INV-01");
    json.extractingPath("$.inverters[0].commStatus").isEqualTo("normal");
    json.extractingPath("$.inverters[0].ratedKw").isEqualTo(105.0);
    json.extractingPath("$.inverters[0].reactiveKvar").isEqualTo(-43.6);
    json.extractingPath("$.inverters[0].dcCurrentA").isEqualTo(140.0);
    json.extractingPath("$.inverters[0].trend.length()").isEqualTo(13);
    json.extractingPath("$.inverters[0].stopped").isEqualTo(false);
    json.extractingPath("$.inverters[0].pending.item").isEqualTo("active_power");
    json.extractingPath("$.inverters[0].pending.status").isEqualTo("sending");
    json.extractingPath("$.inverters[0].pending.setting.kind").isEqualTo("percent");
    json.extractingPath("$.inverters[0].pending.setting.value").isEqualTo(80);
    json.extractingPath("$.inverters[0].pendingScan").isNull();
    json.extractingPath("$.inverters[1].commStatus").isEqualTo("abnormal");
    json.extractingPath("$.inverters[1].activeKw").isNull();
    json.extractingPath("$.inverters[1].trend.length()").isEqualTo(0);
    json.extractingPath("$.inverters[2].stopped").isEqualTo(true);
  }

  @Test
  void 고객과_담당이_아닌_운영자는_403_없는_발전소는_404() {
    assertThat(get("/api/plants/p-gangbyeon/control", customer)).hasStatus(403);
    assertThat(get("/api/plants/p-gangbyeon/control", operator)).hasStatus(403);
    assertThat(get("/api/plants/p-none/control", admin)).hasStatus(404);
  }
}
