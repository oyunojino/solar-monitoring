package dev.solarmonitoring.api.mlpe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.api.TestcontainersConfig;
import dev.solarmonitoring.domain.Kst;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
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

/** 강변발전소 M01에 2026-03-09·10과 오늘 계측을 넣고 MLPE API를 확인한다. M02는 계측이 없다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MlpeApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String operator;
  String customer;

  /** 오늘 계측 두 건을 넣었는지(자정 직후에는 넣지 않는다) */
  boolean todayInserted;

  Instant todayLast;

  static final double[] POWER = {100, 200, 300, 300, 100, 50};
  static final Double[] PEAK = {110.0, 220.0, 330.0, 310.0, 105.0, null};
  static final double[] TOTAL = {1010, 1030, 1055, 1080, 1090, 1095};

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

  void insert(Instant time, double power, Double peak, double total) {
    jdbc.update(
        "insert into mlpe_measurement (time, plant_id, module_id, power_w, total_energy_wh, received_at, peak_w) values (?, 'p-gangbyeon', 'M01', ?, ?, ?, ?)",
        Timestamp.from(time),
        power,
        total,
        Timestamp.from(time.plusSeconds(312)),
        peak);
  }

  static Instant kst(String date, int h, int m) {
    return LocalDate.parse(date).atTime(LocalTime.of(h, m)).atZone(Kst.ZONE).toInstant();
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    insert(kst("2026-03-09", 23, 55), 0, null, 1000);
    for (int i = 0; i < 6; i++) insert(kst("2026-03-10", 10, 5 * i), POWER[i], PEAK[i], TOTAL[i]);
    Instant now = Instant.now();
    Instant todayStart = now.atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
    Instant t1 =
        now.truncatedTo(ChronoUnit.MINUTES)
            .minusSeconds(now.atZone(Kst.ZONE).getMinute() % 5 * 60L)
            .minusSeconds(600);
    Instant t0 = t1.minusSeconds(300);
    if (!t0.isBefore(todayStart)) {
      insert(t0, 500, 520.0, 2000);
      insert(t1, 600, 640.0, 2010);
      todayInserted = true;
      todayLast = t1;
    }
  }

  @Test
  void 목록과_구성() {
    assertThat(get("/api/mlpe/plants?businessId=biz-narae", admin))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$[*].id")
        .isEqualTo(java.util.List.of("p-gangbyeon"));
    var list =
        assertThat(get("/api/mlpe/plants?businessId=biz-gaon", operator)).hasStatusOk().bodyJson();
    list.extractingPath("$[0].id").isEqualTo("p-haessal2");
    list.extractingPath("$[0].moduleCount").isEqualTo(48);
    list.extractingPath("$[0].zoneCount").isEqualTo(2);
    assertThat(get("/api/mlpe/plants?businessId=biz-gaon", customer)).hasStatus(403);

    var layout = json("/api/mlpe/plants/p-gangbyeon/layout");
    assertThat(layout.get("ratedW").asInt()).isEqualTo(550);
    assertThat(layout.get("stringCount").asInt()).isEqualTo(5);
    assertThat(layout.get("zones").get(1).get("name").asString()).isEqualTo("B구역");
    assertThat(layout.get("zones").get(1).get("rows").asInt()).isEqualTo(3);
    var m = layout.get("modules").get(0);
    assertThat(m.get("id").asString()).isEqualTo("M01");
    assertThat(m.get("zoneId").asString()).isEqualTo("z1");
    assertThat(m.get("order").asInt()).isEqualTo(1);
  }

  @Test
  void 이력은_기간_실발전량() {
    var day = json("/api/mlpe/plants/p-gangbyeon/history?unit=day&date=2026-03-10");
    assertThat(day.get("inProgress").asBoolean()).isFalse();
    assertThat(day.get("modules").get(0).get("energyKwh").asDouble())
        .isCloseTo(0.095, within(1e-9));
    assertThat(day.get("modules").get(1).get("energyKwh").asDouble()).isZero();
    // 월 시작 전 값이 없으면 월 첫 값(3/9 23:55)부터
    var month = json("/api/mlpe/plants/p-gangbyeon/history?unit=month&date=2026-03");
    assertThat(month.get("modules").get(0).get("energyKwh").asDouble())
        .isCloseTo(0.095, within(1e-9));
  }

  @Test
  void 모듈_추이() {
    var day = json("/api/mlpe/plants/p-gangbyeon/modules/M01/trend?unit=day&date=2026-03-10");
    assertThat(day.get("unit").asString()).isEqualTo("day");
    var points = day.get("points");
    assertThat(points.size()).isEqualTo(24);
    var p = points.get(10);
    assertThat(p.get("start").asString()).isEqualTo(kst("2026-03-10", 10, 0).toString());
    assertThat(p.get("actualKwh").asDouble()).isCloseTo(0.095, within(1e-9));
    assertThat(p.get("energyKwh").asDouble()).isCloseTo(1050 * 5 / 60.0 / 1000, within(1e-9));
    assertThat(p.get("maxW").asDouble()).isEqualTo(330);
    assertThat(points.get(9).get("actualKwh").asDouble()).isZero();

    var month =
        json("/api/mlpe/plants/p-gangbyeon/modules/M01/trend?unit=month&date=2026-03")
            .get("points");
    assertThat(month.get(8).get("actualKwh").asDouble()).isZero();
    assertThat(month.get(9).get("actualKwh").asDouble()).isCloseTo(0.095, within(1e-9));
    assertThat(month.get(9).get("maxW").asDouble()).isEqualTo(330);
  }

  @Test
  void 실시간() {
    var r = json("/api/mlpe/plants/p-gangbyeon/realtime");
    var trend = json("/api/mlpe/plants/p-gangbyeon/modules/M01/trend?unit=realtime");
    assertThat(trend.get("key").asString())
        .isEqualTo(Instant.now().atZone(Kst.ZONE).toLocalDate().toString());
    if (!todayInserted) return;
    assertThat(r.get("measuredAt").asString()).isEqualTo(todayLast.plusSeconds(300).toString());
    var m1 = r.get("modules").get(0);
    assertThat(m1.get("powerW").asDouble()).isEqualTo(600);
    // 어제까지 마지막 값(1095)부터
    assertThat(m1.get("todayKwh").asDouble()).isCloseTo(0.915, within(1e-9));
    assertThat(r.get("modules").get(1).get("powerW").asDouble()).isZero();
    assertThat(r.get("modules").get(1).get("todayKwh").asDouble()).isZero();

    var points = trend.get("points");
    assertThat(points.size()).isEqualTo(2);
    assertThat(points.get(0).get("actualKwh").asDouble()).isCloseTo(0.905, within(1e-9));
    assertThat(points.get(1).get("actualKwh").asDouble()).isCloseTo(0.01, within(1e-9));
    assertThat(points.get(1).get("maxW").asDouble()).isEqualTo(640);
  }

  @Test
  void 오류와_권한() {
    assertThat(get("/api/mlpe/plants/p-noeul/layout", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("MLPE_NOT_FOUND");
    assertThat(get("/api/mlpe/plants/p-none/realtime", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("MLPE_NOT_FOUND");
    assertThat(get("/api/mlpe/plants/p-gangbyeon/modules/M99/trend?unit=realtime", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("MODULE_NOT_FOUND");
    assertThat(get("/api/mlpe/plants/p-gangbyeon/layout", operator)).hasStatus(403);
    assertThat(get("/api/mlpe/plants/p-gangbyeon/layout", customer)).hasStatusOk();
    assertThat(get("/api/mlpe/plants/p-gangbyeon/history?unit=week&date=2026", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_PERIOD");
    assertThat(get("/api/mlpe/plants/p-gangbyeon/history?unit=year&date=2021", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("BEFORE_INSTALL");
    assertThat(get("/api/mlpe/plants/p-gangbyeon/modules/M01/trend?unit=year&date=2099", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("FUTURE_PERIOD");
  }
}
