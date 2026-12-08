package dev.solarmonitoring.api.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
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

/** 시드 DB에 최근 계측을 넣고 실시간·대시보드·목록 API를 확인한다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MonitoringApiTests {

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
    // 노을발전소 INV-032·033에 최근 15분 계측(5분마다), 나머지 인버터는 없음
    Instant lastEnd = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(60);
    for (int i = 0; i < 3; i++) {
      Instant end = lastEnd.minusSeconds(300L * i);
      for (String dev : List.of("INV-032", "INV-033")) {
        jdbc.update(
            """
            insert into inverter_measurement values (?, ?, 'p-noeul', 60, 1, 380, 380, 380, 90, 90, 90,
              650, 92, 30, 5000, 5, ?)
            """,
            Timestamp.from(end.minusSeconds(300)),
            dev,
            Timestamp.from(end.plusSeconds(12)));
      }
    }
    jdbc.update(
        "insert into sensor_measurement values (?, 'SEN-009', 'p-noeul', 720, null, ?)",
        Timestamp.from(lastEnd.minusSeconds(300)),
        Timestamp.from(lastEnd.plusSeconds(12)));
    jdbc.update(
        "insert into weather_observation values (?, 'p-noeul', '구름많음', 18.5, 20)",
        Timestamp.from(lastEnd.minusSeconds(300)));
    jdbc.update(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at)
        values ('p-noeul', 'INV-033', 'low_generation', 'info', 'INV-02 발전 저하', now())
        """);
  }

  @Test
  void 실시간_현황() {
    var r = get("/api/plants/p-noeul/realtime", admin);
    assertThat(r).hasStatusOk();
    var json = assertThat(r).bodyJson();
    json.extractingPath("$.plant.voltageType").isEqualTo("line");
    json.extractingPath("$.comm.status").isEqualTo("normal");
    json.extractingPath("$.grid.status").isEqualTo("normal");
    json.extractingPath("$.currentOutputKw").isEqualTo(120.0);
    json.extractingPath("$.irradianceWm2").isEqualTo(720.0);
    json.extractingPath("$.weather.condition").isEqualTo("구름많음");
    json.extractingPath("$.hourlyEnergyKwh.length()").isEqualTo(24);
    json.extractingPath("$.inverters.length()").isEqualTo(8);
    json.extractingPath("$.inverters[0].name").isEqualTo("INV-01");
    json.extractingPath("$.inverters[0].status").isEqualTo("ok");
    json.extractingPath("$.inverters[1].status").isEqualTo("low_generation");
    json.extractingPath("$.inverters[2].status").isEqualTo("old");
    json.extractingPath("$.inverters[2].outputKw").isNull();
    json.extractingPath("$.inverters[2].lastReceivedAt").isNull();
  }

  @Test
  void 대시보드는_볼_수_있는_발전소_현황() {
    var r = get("/api/dashboard/plants?businessId=biz-gaon", admin);
    assertThat(r).hasStatusOk().bodyJson().extractingPath("$.plants.length()").isEqualTo(7);
    var noeul = assertThat(get("/api/dashboard/plants?businessId=biz-gaon", operator)).bodyJson();
    noeul.extractingPath("$.plants.length()").isEqualTo(4);
    var p = assertThat(r).bodyJson();
    p.extractingPath("$.measuredAt").isNotNull();
    p.extractingPath("$.plants[?(@.id=='p-noeul')].activeAlarmLevels[0]")
        .isEqualTo(List.of("info"));
    p.extractingPath("$.plants[?(@.id=='p-noeul')].commStatus").isEqualTo(List.of("normal"));
    p.extractingPath("$.plants[?(@.id=='p-solmaru')].currentOutputKw")
        .isEqualTo(java.util.Arrays.asList((Object) null));
  }

  @Test
  void 발전소_목록은_이름순이고_역할별_범위() {
    assertThat(get("/api/plants?businessId=biz-gaon", operator))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$[*].id")
        .isEqualTo(List.of("p-deulnyeok", "p-baramgol", "p-haessal1", "p-haessal2"));
    assertThat(get("/api/plants?businessId=biz-narae", customer))
        .bodyJson()
        .extractingPath("$[0].installedOn")
        .isEqualTo("2022-11-11");
  }

  @Test
  void 볼_수_없으면_403_없으면_404() {
    assertThat(get("/api/dashboard/plants?businessId=biz-gaon", customer)).hasStatus(403);
    assertThat(get("/api/plants", admin)).hasStatus(403);
    assertThat(get("/api/plants/p-noeul/realtime", customer)).hasStatus(403);
    assertThat(get("/api/plants/p-noeul/realtime", operator)).hasStatus(403);
    assertThat(get("/api/plants/p-none/realtime", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("PLANT_NOT_FOUND");
    // 관리자는 지금 고른 사업자가 아니어도 발전소 사업자를 볼 수 있으면 조회한다.
    assertThat(get("/api/plants/p-narae1/realtime", admin)).hasStatusOk();
  }
}
