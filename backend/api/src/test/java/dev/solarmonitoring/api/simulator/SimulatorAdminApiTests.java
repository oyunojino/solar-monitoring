package dev.solarmonitoring.api.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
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

/** 이 테스트만 쓰는 발전소(biz-narae, 인버터 2대, RTU)를 만들고 끝나면 지운다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SimulatorAdminApiTests {

  static final String PLANT = "p-simtest";

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String operator;

  String login(String id) {
    MvcTestResult r =
        mvc.post()
            .uri("/api/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"loginId\":\"%s\",\"password\":\"demo1234\"}".formatted(id))
            .exchange();
    return json(r).get("accessToken").asString();
  }

  static JsonNode json(MvcTestResult r) {
    return JsonMapper.shared().readTree(r.getResponse().getContentAsByteArray());
  }

  MvcTestResult get(String uri, String token) {
    return mvc.get().uri(uri).header("Authorization", "Bearer " + token).exchange();
  }

  MvcTestResult send(String method, String uri, String token, Object body) {
    var req = method.equals("PUT") ? mvc.put().uri(uri) : mvc.post().uri(uri);
    return req.header("Authorization", "Bearer " + token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(JsonMapper.shared().writeValueAsString(body))
        .exchange();
  }

  MvcTestResult inject(Map<String, Object> target, String type, Object minutes) {
    var body = new HashMap<String, Object>(Map.of("plantId", PLANT, "type", type));
    body.put("target", target);
    body.put("minutes", minutes);
    return send("POST", "/api/simulator/injections", admin, body);
  }

  static Map<String, Object> inverter(int seq) {
    return Map.of("kind", "inverter", "inverter", seq);
  }

  static final Map<String, Object> RTU = Map.of("kind", "rtu");

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    jdbc.update(
        """
        insert into plant (id, business_id, name, region, latitude, longitude, capacity_kw,
          installed_on, grid_type, contract_type, unit_price, rec_weight)
        values (?, 'biz-narae', '시뮬레이터시험', '전남 해남군', 34.8, 126.9, 20, '2024-01-01', 'high',
          'spot', null, 1)
        """,
        PLANT);
    jdbc.update(
        "insert into rtu (id, name, plant_id) values ('rtu-p-simtest', 'RTU-901', ?)", PLANT);
    jdbc.update(
        """
        insert into device (id, type, model, rated_kw, plant_id, plant_seq) values
          ('INV-901', 'inverter', '시험', 10, ?, 1), ('INV-902', 'inverter', '시험', 10, ?, 2)
        """,
        PLANT,
        PLANT);
  }

  @BeforeEach
  void reset() {
    jdbc.update("delete from sim_injection where plant_id = ?", PLANT);
    jdbc.update("delete from sim_plant where plant_id = ?", PLANT);
  }

  @AfterAll
  void cleanUp() {
    jdbc.update("delete from sim_injection where plant_id = ?", PLANT);
    jdbc.update("delete from device where id in ('INV-901', 'INV-902')");
    jdbc.update("delete from plant where id = ?", PLANT);
  }

  @Test
  void 상태는_사업자의_발전소를_이름순으로() {
    var r = get("/api/simulator?businessId=biz-narae", admin);
    assertThat(r).hasStatusOk();
    var body = json(r);
    assertThat(body.get("intervalSec").asInt()).isEqualTo(300);
    JsonNode mine = null;
    String prev = "";
    for (JsonNode p : body.get("plants")) {
      assertThat(p.get("plantName").asString()).isGreaterThanOrEqualTo(prev);
      prev = p.get("plantName").asString();
      if (p.get("plantId").asString().equals(PLANT)) mine = p;
    }
    assertThat(mine).isNotNull();
    // 설정 행이 없으면 처음부터 실행 중
    assertThat(mine.get("running").asBoolean()).isTrue();
    assertThat(mine.get("since").isNull()).isTrue();
    assertThat(mine.get("weather").asString()).isEqualTo("auto");
    assertThat(mine.get("inverterCount").asInt()).isEqualTo(2);
    assertThat(mine.get("rtuName").asString()).isEqualTo("RTU-901");
  }

  @Test
  void 날씨를_바꾸고_틀린_값은_400() {
    var r =
        send("PUT", "/api/simulator/plants/" + PLANT + "/settings", admin, Map.of("weather", "흐림"));
    assertThat(r).hasStatusOk();
    assertThat(json(r).get("weather").asString()).isEqualTo("흐림");
    assertThat(
            jdbc.queryForObject(
                "select weather from sim_plant where plant_id = ?", String.class, PLANT))
        .isEqualTo("흐림");

    var bad =
        send("PUT", "/api/simulator/plants/" + PLANT + "/settings", admin, Map.of("weather", "눈"));
    assertThat(bad).hasStatus(400);
    assertThat(json(bad).get("code").asString()).isEqualTo("INVALID_INPUT");
    assertThat(json(bad).get("message").asString()).isEqualTo("날씨 조건을 고르세요.");
  }

  @Test
  void 정지와_시작은_시각을_남기고_같은_상태면_그대로() {
    var stop = json(send("POST", "/api/simulator/plants/" + PLANT + "/stop", admin, Map.of()));
    assertThat(stop.get("running").asBoolean()).isFalse();
    String since = stop.get("since").asString();
    assertThat(Instant.parse(since)).isCloseTo(Instant.now(), within());

    var again = json(send("POST", "/api/simulator/plants/" + PLANT + "/stop", admin, Map.of()));
    assertThat(again.get("since").asString()).isEqualTo(since);

    var start = json(send("POST", "/api/simulator/plants/" + PLANT + "/start", admin, Map.of()));
    assertThat(start.get("running").asBoolean()).isTrue();
    assertThat(Instant.parse(start.get("since").asString())).isAfterOrEqualTo(Instant.parse(since));
  }

  static org.assertj.core.data.TemporalUnitOffset within() {
    return new org.assertj.core.data.TemporalUnitWithinOffset(
        1, java.time.temporal.ChronoUnit.MINUTES);
  }

  @Test
  void 주입하면_이력에_진행으로_보인다() {
    var r = inject(inverter(2), "fault", 15);
    assertThat(r).hasStatus(201);
    var body = json(r);
    assertThat(body.get("plantId").asString()).isEqualTo(PLANT);
    assertThat(body.get("plantName").asString()).isEqualTo("시뮬레이터시험");
    assertThat(body.get("target").toString()).isEqualTo("{\"kind\":\"inverter\",\"inverter\":2}");
    assertThat(body.get("targetName").asString()).isEqualTo("INV-02");
    assertThat(body.get("type").asString()).isEqualTo("fault");
    assertThat(body.get("status").asString()).isEqualTo("running");
    assertThat(body.get("requestedBy").asString()).isEqualTo("김관리");
    assertThat(
            Duration.between(
                Instant.parse(body.get("startedAt").asString()),
                Instant.parse(body.get("endsAt").asString())))
        .isEqualTo(Duration.ofMinutes(15));
    assertThat(
            jdbc.queryForObject(
                "select device_id from sim_injection where id = ?",
                String.class,
                Long.parseLong(body.get("id").asString())))
        .isEqualTo("INV-902");

    var rtu = json(inject(RTU, "delay", "5"));
    assertThat(rtu.get("target").toString()).isEqualTo("{\"kind\":\"rtu\"}");
    assertThat(rtu.get("targetName").asString()).isEqualTo("RTU-901");

    // 끝난 주입
    jdbc.update(
        """
        insert into sim_injection (plant_id, target_kind, device_id, type, started_at, ends_at, requested_by)
        values (?, 'inverter', 'INV-901', 'duplicate', now() - interval '2 hours', now() - interval '1 hour', 'u-admin')
        """,
        PLANT);
    var list = json(get("/api/simulator/injections?businessId=biz-narae", admin));
    List<JsonNode> mine = new java.util.ArrayList<>();
    list.forEach(j -> {
      if (j.get("plantId").asString().equals(PLANT)) mine.add(j);
    });
    assertThat(mine).hasSize(3);
    assertThat(mine.get(0).get("id").asString()).isEqualTo(rtu.get("id").asString());
    assertThat(mine.get(2).get("status").asString()).isEqualTo("ended");
    assertThat(mine.get(2).get("targetName").asString()).isEqualTo("INV-01");
  }

  @Test
  void 입력_오류는_400() {
    assertThat(json(inject(inverter(3), "fault", 5)).get("message").asString())
        .isEqualTo("주입 대상을 고르세요.");
    assertThat(json(inject(Map.of("kind", "x"), "fault", 5)).get("message").asString())
        .isEqualTo("주입 대상을 고르세요.");
    assertThat(json(inject(RTU, "fault", 5)).get("message").asString())
        .isEqualTo("대상에 맞는 유형을 고르세요.");
    var r = inject(inverter(1), "delay", 61);
    assertThat(r).hasStatus(400);
    assertThat(json(r).get("message").asString()).isEqualTo("1~60분 사이 정수로 입력하세요.");
    assertThat(json(inject(inverter(1), "delay", 1.5)).get("message").asString())
        .isEqualTo("1~60분 사이 정수로 입력하세요.");
    assertThat(json(inject(inverter(1), "delay", null)).get("message").asString())
        .isEqualTo("지속 시간을 입력하세요.");
  }

  @Test
  void 정지_중이거나_같은_대상에_진행_중이면_409() {
    assertThat(inject(inverter(1), "delay", 10)).hasStatus(201);
    var busy = inject(inverter(1), "fault", 10);
    assertThat(busy).hasStatus(409);
    assertThat(json(busy).get("code").asString()).isEqualTo("INJECTION_IN_PROGRESS");
    // 다른 대상은 된다
    assertThat(inject(inverter(2), "delay", 10)).hasStatus(201);
    assertThat(inject(RTU, "duplicate", 10)).hasStatus(201);

    send("POST", "/api/simulator/plants/" + PLANT + "/stop", admin, Map.of());
    var stopped = inject(RTU, "delay", 10);
    assertThat(stopped).hasStatus(409);
    assertThat(json(stopped).get("code").asString()).isEqualTo("SIMULATOR_STOPPED");
  }

  @Test
  void 관리자만() {
    assertThat(get("/api/simulator?businessId=biz-gaon", operator)).hasStatus(403);
    assertThat(get("/api/simulator/injections?businessId=biz-gaon", operator)).hasStatus(403);
    assertThat(send("POST", "/api/simulator/plants/p-haessal1/stop", operator, Map.of()))
        .hasStatus(403);
    assertThat(get("/api/simulator?businessId=biz-none", admin)).hasStatus(403);
    assertThat(send("POST", "/api/simulator/plants/p-none/start", admin, Map.of())).hasStatus(404);
    var r = send("POST", "/api/simulator/injections", operator, Map.of("plantId", PLANT));
    assertThat(r).hasStatus(403);
  }
}
