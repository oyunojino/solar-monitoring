package dev.solarmonitoring.api.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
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
 * 새벽발전소(2025-07-01 설치)에 2026-03-10, 11 이틀 같은 계측을 넣는다. 10일은 일별 통계를 저장하고 11일은 원자료로 계산해 결과가 같은지 본다.
 */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class HistoryApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;

  // 10:00(KST)부터 5분 구간 6개
  static final double[] KW_A = {10, 20, 30, 30, 10, 1.8};
  static final double[] KWH_A = {0.833, 1.667, 2.5, 2.5, 0.833, 0.15};
  static final double[] KW_B = {10, 0, 20, 40, 10, 0.6};
  static final double[] KWH_B = {0.833, 0, 1.667, 3.333, 0.833, 0.05}; // 0.05는 빼고 더한다
  static final double[] IRRADIANCE = {600, 600, 600, 600, 30, 600};
  static final double DAY_TOTAL = 8.483 + 6.666;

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

  MvcTestResult get(String uri) {
    return mvc.get().uri(uri).header("Authorization", "Bearer " + admin).exchange();
  }

  JsonNode json(String uri) {
    var r = get(uri);
    assertThat(r).hasStatusOk();
    return JsonMapper.shared().readTree(r.getResponse().getContentAsByteArray());
  }

  static Instant kst(LocalDate day, int hour, int minute) {
    return day.atTime(LocalTime.of(hour, minute))
        .atZone(dev.solarmonitoring.domain.Kst.ZONE)
        .toInstant();
  }

  void insertDay(LocalDate day, double totalBase) {
    for (int i = 0; i < 6; i++) {
      Instant t = kst(day, 10, 5 * i);
      Timestamp ts = Timestamp.from(t);
      Timestamp recv = Timestamp.from(t.plusSeconds(312));
      jdbc.update(
          "insert into inverter_measurement values (?, 'INV-043', 'p-saebyeok', ?, 0, 380, 380, 380, 10, 10, 10, 650, 1, 30, ?, ?, ?)",
          ts,
          KW_A[i],
          totalBase + 1000 + i,
          KWH_A[i],
          recv);
      jdbc.update(
          "insert into inverter_measurement values (?, 'INV-044', 'p-saebyeok', ?, 0, 380, 380, 380, 10, 10, 10, 650, 1, 30, ?, ?, ?)",
          ts,
          KW_B[i],
          totalBase + 2000 + i,
          KWH_B[i],
          recv);
      jdbc.update(
          "insert into sensor_measurement values (?, 'SEN-013', 'p-saebyeok', ?, null, ?)",
          ts,
          IRRADIANCE[i],
          recv);
    }
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    insertDay(LocalDate.of(2026, 3, 10), 0);
    insertDay(LocalDate.of(2026, 3, 11), 100);
    jdbc.queryForObject("select refresh_day_stats('2026-03-10', '2026-03-10', 50)", Integer.class);
  }

  void assertDay(JsonNode h, LocalDate day) {
    assertThat(h.get("totalEnergyKwh").asDouble())
        .isCloseTo(DAY_TOTAL, org.assertj.core.data.Offset.offset(1e-9));
    assertThat(h.get("series").size()).isEqualTo(24);
    assertThat(h.get("series").get(10).get("energyKwh").asDouble())
        .isCloseTo(DAY_TOTAL, org.assertj.core.data.Offset.offset(1e-9));
    assertThat(h.get("series").get(9).get("energyKwh").asDouble()).isZero();
    assertThat(h.get("maxOutput").get("kw").asDouble()).isEqualTo(70);
    assertThat(h.get("maxOutput").get("at").asString()).isEqualTo(kst(day, 10, 20).toString());
    var a = h.get("inverters").get(0);
    assertThat(a.get("name").asString()).isEqualTo("INV-01");
    assertThat(a.get("energyKwh").asDouble())
        .isCloseTo(8.483, org.assertj.core.data.Offset.offset(1e-9));
    assertThat(a.get("maxOutput").get("kw").asDouble()).isEqualTo(30);
    assertThat(a.get("maxOutput").get("at").asString()).isEqualTo(kst(day, 10, 15).toString());
    assertThat(a.get("availabilityPercent").asDouble()).isEqualTo(100);
    var b = h.get("inverters").get(1);
    assertThat(b.get("maxOutput").get("kw").asDouble()).isEqualTo(40);
    assertThat(b.get("availabilityPercent").asDouble()).isEqualTo(80);
    var c = h.get("inverters").get(2);
    assertThat(c.get("energyKwh").asDouble()).isZero();
    assertThat(c.get("maxOutput").get("at").isNull()).isTrue();
    assertThat(c.get("availabilityPercent").isNull()).isTrue();
  }

  @Test
  void 저장한_통계와_원자료_계산이_같다() {
    var stored = json("/api/plants/p-saebyeok/history?unit=day&date=2026-03-10");
    assertDay(stored, LocalDate.of(2026, 3, 10));
    assertThat(stored.get("cumulativeEnergyKwh").asDouble()).isEqualTo(1005 + 2005);
    assertThat(stored.get("comparison").get("previousEnergyKwh").asDouble()).isZero();
    assertThat(stored.get("comparison").get("changePercent").isNull()).isTrue();

    var raw = json("/api/plants/p-saebyeok/history?unit=day&date=2026-03-11");
    assertDay(raw, LocalDate.of(2026, 3, 11));
    assertThat(raw.get("comparison").get("changePercent").asDouble())
        .isCloseTo(0, org.assertj.core.data.Offset.offset(1e-9));

    // 11일도 저장하면 응답이 그대로다.
    jdbc.queryForObject("select refresh_day_stats('2026-03-11', '2026-03-11', 50)", Integer.class);
    assertThat(json("/api/plants/p-saebyeok/history?unit=day&date=2026-03-11")).isEqualTo(raw);
  }

  @Test
  void 월간과_년간() {
    var m = json("/api/plants/p-saebyeok/history?unit=month&date=2026-03");
    assertThat(m.get("inProgress").asBoolean()).isFalse();
    assertThat(m.get("totalEnergyKwh").asDouble())
        .isCloseTo(2 * DAY_TOTAL, org.assertj.core.data.Offset.offset(1e-9));
    assertThat(m.get("series").size()).isEqualTo(31);
    assertThat(m.get("series").get(9).get("energyKwh").asDouble())
        .isCloseTo(DAY_TOTAL, org.assertj.core.data.Offset.offset(1e-9));
    // 같은 최대출력이면 앞선 날
    assertThat(m.get("maxOutput").get("at").asString())
        .isEqualTo(kst(LocalDate.of(2026, 3, 10), 10, 20).toString());
    assertThat(m.get("peak").get("start").asString())
        .isEqualTo(kst(LocalDate.of(2026, 3, 10), 0, 0).toString());
    assertThat(m.get("dailyAverage").get("days").asInt()).isEqualTo(31);
    // 전년 동월(2025-03)은 설치 전
    assertThat(m.get("comparison").get("previousEnergyKwh").isNull()).isTrue();
    assertThat(m.get("inverters").get(1).get("availabilityPercent").asDouble()).isEqualTo(80);

    var y = json("/api/plants/p-saebyeok/history?unit=year&date=2026");
    assertThat(y.get("series").size()).isEqualTo(12);
    assertThat(y.get("series").get(2).get("energyKwh").asDouble())
        .isCloseTo(2 * DAY_TOTAL, org.assertj.core.data.Offset.offset(1e-9));
  }

  @Test
  void 조회_조건_오류와_권한() {
    assertThat(get("/api/plants/p-saebyeok/history?unit=week&date=2026-03"))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_PERIOD");
    assertThat(get("/api/plants/p-saebyeok/history?unit=month&date=2026-13"))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_PERIOD");
    assertThat(get("/api/plants/p-saebyeok/history?unit=month&date=2025-06"))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("BEFORE_INSTALL");
    assertThat(get("/api/plants/p-saebyeok/history?unit=year&date=2099"))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("FUTURE_PERIOD");
    assertThat(get("/api/plants/p-none/history?unit=year&date=2026")).hasStatus(404);
    String customer = login("customer");
    assertThat(
            mvc.get()
                .uri("/api/plants/p-saebyeok/history?unit=year&date=2026")
                .header("Authorization", "Bearer " + customer)
                .exchange())
        .hasStatus(403);
  }

  @Test
  void 오늘은_진행_중이고_원자료로_계산한다() {
    var today = Instant.now().atZone(dev.solarmonitoring.domain.Kst.ZONE).toLocalDate();
    var h = json("/api/plants/p-saebyeok/history?unit=day&date=" + today);
    assertThat(h.get("inProgress").asBoolean()).isTrue();
    assertThat(h.get("series").get(23).get("energyKwh").isNull()).isTrue();
  }
}
