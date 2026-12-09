package dev.solarmonitoring.api.equipment;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import dev.solarmonitoring.domain.Kst;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 들녘발전소: INV-016은 최근 10분 두 번 수신(정상), INV-017은 40분 전 한 번(OLD), 일사량계 SEN-005는 정상. RTU-003 로그는 최근 성공
 * 2건과 3일 전 성공 25건·실패 1건, 100일 전 1건.
 */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class EquipmentApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String operator;
  String customer;
  Instant lastEnd;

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

  JsonNode json(String uri) {
    var r = get(uri, admin);
    assertThat(r).hasStatusOk();
    return JsonMapper.shared().readTree(r.getResponse().getContentAsByteArray());
  }

  void inverter(String dev, Instant end, double kw) {
    jdbc.update(
        """
        insert into inverter_measurement values (?, ?, 'p-deulnyeok', ?, 3.5, 380, 381, 379, 90, 91, 89,
          640, 92, 31, 5000, 5, ?)
        """,
        Timestamp.from(end.minusSeconds(300)),
        dev,
        kw,
        Timestamp.from(end.plusSeconds(12)));
  }

  void log(Instant at, String result, Integer ms) {
    jdbc.update(
        "insert into rtu_log (time, rtu_id, result, response_ms, message) values (?, 'rtu-p-deulnyeok', ?, ?, ?)",
        Timestamp.from(at),
        result,
        ms,
        result.equals("success") ? "정상 수신" : "응답 없음");
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    lastEnd = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(60);
    inverter("INV-016", lastEnd, 60);
    inverter("INV-016", lastEnd.minusSeconds(300), 58);
    inverter("INV-017", lastEnd.minusSeconds(2400), 40);
    for (int i = 0; i < 2; i++) {
      Instant end = lastEnd.minusSeconds(300L * i);
      jdbc.update(
          "insert into sensor_measurement values (?, 'SEN-005', 'p-deulnyeok', 710, null, ?)",
          Timestamp.from(end.minusSeconds(300)),
          Timestamp.from(end.plusSeconds(12)));
      log(end.plusSeconds(12), "success", 12000);
    }
    LocalDate threeDaysAgo = Instant.now().atZone(Kst.ZONE).toLocalDate().minusDays(3);
    Instant noon = threeDaysAgo.atTime(12, 0).atZone(Kst.ZONE).toInstant();
    for (int i = 0; i < 25; i++) log(noon.plusSeconds(300L * i), "success", 12000 + i);
    log(noon.plusSeconds(300L * 25 + 60), "failure", null);
    log(Instant.now().minusSeconds(100L * 86400), "success", 12000);
  }

  @Test
  void 포인트는_설비별_최신값과_통신_상태() {
    var p = json("/api/points?plantId=p-deulnyeok");
    assertThat(p.get("plant").get("name").asString()).isEqualTo("들녘발전소");
    assertThat(p.get("updatedAt").asString()).isEqualTo(lastEnd.plusSeconds(12).toString());
    var devices = p.get("devices");
    assertThat(devices.size()).isEqualTo(11); // 인버터 10 + 일사량계
    assertThat(devices.get(0).get("name").asString()).isEqualTo("INV-01");
    assertThat(devices.get(10).get("name").asString()).isEqualTo("일사량계");
    assertThat(devices.get(10).get("kind").asString()).isEqualTo("irradiance_meter");
    assertThat(p.get("points").size()).isEqualTo(10 * 11 + 1);

    var active = p.get("points").get(0);
    assertThat(active.get("key").asString()).isEqualTo("active_power");
    assertThat(active.get("name").asString()).isEqualTo("유효전력");
    assertThat(active.get("unit").asString()).isEqualTo("kW");
    assertThat(active.get("value").asDouble()).isEqualTo(60);
    assertThat(active.get("status").asString()).isEqualTo("normal");
    assertThat(p.get("points").get(1).get("value").asDouble()).isEqualTo(3.5);

    var old = p.get("points").get(11); // INV-02 유효전력
    assertThat(old.get("status").asString()).isEqualTo("old");
    assertThat(old.get("value").isNull()).isTrue();
    assertThat(old.get("receivedAt").asString())
        .isEqualTo(lastEnd.minusSeconds(2400 - 12).toString());
    var never = p.get("points").get(22); // INV-03: 받은 적 없음
    assertThat(never.get("receivedAt").isNull()).isTrue();

    var irr = p.get("points").get(110);
    assertThat(irr.get("value").asDouble()).isEqualTo(710);
    assertThat(irr.get("unit").asString()).isEqualTo("W/m²");
  }

  @Test
  void 포인트_필터() {
    var byDevice = json("/api/points?plantId=p-deulnyeok&deviceId=INV-016").get("points");
    assertThat(byDevice.size()).isEqualTo(11);
    var normal = json("/api/points?plantId=p-deulnyeok&status=normal").get("points");
    assertThat(normal.size()).isEqualTo(12); // INV-01 11개 + 일사량
    var q = json("/api/points?plantId=p-deulnyeok&q=Dc").get("points");
    assertThat(q.size()).isEqualTo(20); // DC 전압·전류 × 인버터 10
    // 설비 목록은 필터와 관계없이 전부
    assertThat(json("/api/points?plantId=p-deulnyeok&deviceId=INV-016").get("devices").size())
        .isEqualTo(11);
  }

  @Test
  void RTU_목록() {
    var list = json("/api/rtus?businessId=biz-gaon");
    assertThat(list.size()).isEqualTo(7);
    JsonNode rtu = null;
    for (JsonNode r : list) if (r.get("id").asString().equals("rtu-p-deulnyeok")) rtu = r;
    assertThat(rtu.get("name").asString()).isEqualTo("RTU-003");
    assertThat(rtu.get("plantName").asString()).isEqualTo("들녘발전소");
    assertThat(rtu.get("commStatus").asString()).isEqualTo("normal");
    assertThat(rtu.get("lastReceivedAt").asString()).isEqualTo(lastEnd.plusSeconds(12).toString());
    assertThat(rtu.get("deviceCount").asInt()).isEqualTo(11);
    assertThat(list.get(0).get("name").asString()).isEqualTo("RTU-001");
    // 운영자는 담당 발전소 4곳
    assertThat(get("/api/rtus?businessId=biz-gaon", operator))
        .bodyJson()
        .extractingPath("$.length()")
        .isEqualTo(4);
  }

  @Test
  void RTU_로그는_기간_결과_페이지_최신순() {
    String day = Instant.now().atZone(Kst.ZONE).toLocalDate().minusDays(3).toString();
    var p1 = json("/api/rtus/rtu-p-deulnyeok/logs?from=" + day + "&to=" + day);
    assertThat(p1.get("total").asLong()).isEqualTo(26);
    assertThat(p1.get("size").asInt()).isEqualTo(20);
    assertThat(p1.get("items").size()).isEqualTo(20);
    var first = p1.get("items").get(0);
    assertThat(first.get("result").asString()).isEqualTo("failure");
    assertThat(first.get("responseMs").isNull()).isTrue();
    assertThat(first.get("type").asString()).isEqualTo("periodic");
    assertThat(p1.get("items").get(1).get("responseMs").asInt()).isEqualTo(12024);

    var p2 = json("/api/rtus/rtu-p-deulnyeok/logs?from=" + day + "&to=" + day + "&page=2");
    assertThat(p2.get("page").asInt()).isEqualTo(2);
    assertThat(p2.get("items").size()).isEqualTo(6);

    var failures =
        json("/api/rtus/rtu-p-deulnyeok/logs?from=" + day + "&to=" + day + "&result=failure");
    assertThat(failures.get("total").asLong()).isEqualTo(1);

    // 기본은 오늘, 보관 기간보다 앞은 보관 첫날로
    var today = json("/api/rtus/rtu-p-deulnyeok/logs");
    assertThat(today.get("from").asString()).isEqualTo(today.get("to").asString());
    var clamped = json("/api/rtus/rtu-p-deulnyeok/logs?from=2000-01-01&to=2999-01-01");
    String oldest = Instant.now().atZone(Kst.ZONE).toLocalDate().minusDays(89).toString();
    assertThat(clamped.get("from").asString()).isEqualTo(oldest);
    assertThat(clamped.get("total").asLong()).isGreaterThanOrEqualTo(28).isLessThan(29 + 1000);
  }

  @Test
  void 권한과_없는_대상() {
    assertThat(get("/api/points?plantId=p-gangbyeon", customer)).hasStatus(403);
    assertThat(get("/api/rtus?businessId=biz-narae", customer)).hasStatus(403);
    assertThat(get("/api/rtus/rtu-p-gangbyeon/logs", customer)).hasStatus(403);
    assertThat(get("/api/points?plantId=p-noeul", operator)).hasStatus(403);
    assertThat(get("/api/rtus/rtu-p-noeul/logs", operator)).hasStatus(403);
    assertThat(get("/api/rtus?businessId=biz-narae", operator)).hasStatus(403);
    assertThat(get("/api/points?plantId=p-none", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("PLANT_NOT_FOUND");
    assertThat(get("/api/rtus/rtu-none/logs", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("RTU_NOT_FOUND");
  }
}
