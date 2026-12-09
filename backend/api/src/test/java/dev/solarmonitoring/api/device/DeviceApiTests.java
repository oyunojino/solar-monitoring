package dev.solarmonitoring.api.device;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterAll;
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

/** 이 테스트만 쓰는 발전소 두 곳(biz-narae)과 여기서 등록한 설비를 쓰고, 끝나면 지운다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DeviceApiTests {

  static final String PLANT = "p-devtest1";
  static final String OTHER = "p-devtest2";

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String customer;
  final List<String> created = new ArrayList<>();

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

  MvcTestResult post(String uri, String token, Object body) {
    return mvc.post()
        .uri(uri)
        .header("Authorization", "Bearer " + token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(JsonMapper.shared().writeValueAsString(body))
        .exchange();
  }

  String create(String type, Double ratedKw) {
    var body = new java.util.HashMap<String, Object>(Map.of("type", type, "model", "시험 모델"));
    if (ratedKw != null) body.put("ratedKw", ratedKw);
    var r = post("/api/devices", admin, body);
    assertThat(r).hasStatus(201);
    String id = json(r).get("id").asString();
    created.add(id);
    return id;
  }

  MvcTestResult link(String deviceId, String plantId) {
    return post("/api/devices/" + deviceId + "/link", admin, Map.of("plantId", plantId));
  }

  Integer seq(String deviceId) {
    return jdbc.queryForObject(
        "select plant_seq from device where id = ?", Integer.class, deviceId);
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    customer = login("customer");
    for (String id : List.of(PLANT, OTHER)) {
      jdbc.update(
          """
          insert into plant (id, business_id, name, region, latitude, longitude, capacity_kw,
            installed_on, grid_type, contract_type, unit_price, rec_weight)
          values (?, 'biz-narae', ?, '전남 해남군', 34.8, 126.9, 100, '2024-01-01', 'high', 'spot', null, 1)
          """,
          id,
          "설비시험" + id);
    }
  }

  @AfterAll
  void cleanUp() {
    for (String id : created) {
      jdbc.update("delete from alarm where device_id = ?", id);
      jdbc.update("delete from device where id = ?", id);
    }
    jdbc.update("delete from plant where id in (?, ?)", PLANT, OTHER);
  }

  @Test
  void 등록하면_일련번호_ID로_미연결() {
    var r =
        post(
            "/api/devices",
            admin,
            Map.of("type", "inverter", "model", " SV-50K ", "ratedKw", 49.5));
    assertThat(r).hasStatus(201);
    var body = json(r);
    created.add(body.get("id").asString());
    assertThat(body.get("id").asString()).matches("INV-\\d{3}");
    assertThat(body.get("model").asString()).isEqualTo("SV-50K");
    assertThat(body.get("ratedKw").asDouble()).isEqualTo(49.5);
    assertThat(body.get("plantId").isNull()).isTrue();
    assertThat(body.get("plantName").isNull()).isTrue();

    // 센서는 정격을 보내도 없다
    var s =
        post(
            "/api/devices",
            admin,
            Map.of("type", "irradiance_sensor", "model", "IR", "ratedKw", 3));
    created.add(json(s).get("id").asString());
    assertThat(json(s).get("id").asString()).matches("SEN-\\d{3}");
    assertThat(json(s).get("ratedKw").isNull()).isTrue();
  }

  @Test
  void 입력_오류는_400() {
    var r = post("/api/devices", admin, Map.of("type", "battery", "model", "x"));
    assertThat(r).hasStatus(400);
    assertThat(json(r).get("code").asString()).isEqualTo("INVALID_INPUT");
    assertThat(json(r).get("message").asString()).isEqualTo("설비 종류를 고르세요.");
    assertThat(
            json(post(
                    "/api/devices", admin, Map.of("type", "inverter", "model", " ", "ratedKw", 10)))
                .get("message")
                .asString())
        .isEqualTo("모델명을 입력하세요.");
    assertThat(
            json(post(
                    "/api/devices",
                    admin,
                    Map.of("type", "inverter", "model", "x", "ratedKw", 1001)))
                .get("message")
                .asString())
        .isEqualTo("0.1~1,000 kW 사이로 입력하세요.");
    assertThat(
            json(post("/api/devices", admin, Map.of("type", "inverter", "model", "x")))
                .get("message")
                .asString())
        .isEqualTo("값을 입력하세요.");
  }

  @Test
  void 연결하면_비어_있는_가장_작은_순번을_쓴다() {
    String a = create("inverter", 10.0);
    String b = create("inverter", 10.0);
    String c = create("inverter", 10.0);
    String s = create("temperature_sensor", null);
    for (String id : List.of(a, b, c, s)) assertThat(link(id, PLANT)).hasStatusOk();
    assertThat(List.of(seq(a), seq(b), seq(c), seq(s))).containsExactly(1, 2, 3, 1);

    var u = post("/api/devices/" + b + "/unlink", admin, Map.of());
    assertThat(u).hasStatusOk();
    assertThat(json(u).get("plantId").isNull()).isTrue();
    assertThat(seq(b)).isNull();

    String d = create("inverter", 10.0);
    var r = link(d, PLANT);
    assertThat(json(r).get("plantId").asString()).isEqualTo(PLANT);
    assertThat(json(r).get("plantName").asString()).isEqualTo("설비시험" + PLANT);
    assertThat(seq(d)).isEqualTo(2);
    assertThat(seq(c)).isEqualTo(3);
  }

  @Test
  void 다른_발전소에_연결된_설비는_409_같은_발전소는_그대로() {
    String a = create("inverter", 10.0);
    assertThat(link(a, OTHER)).hasStatusOk();
    var r = link(a, PLANT);
    assertThat(r).hasStatus(409);
    assertThat(json(r).get("code").asString()).isEqualTo("ALREADY_LINKED");
    var again = link(a, OTHER);
    assertThat(again).hasStatusOk();
    assertThat(seq(a)).isEqualTo(1);
  }

  @Test
  void 동시에_연결해도_순번이_겹치지_않는다() throws Exception {
    List<String> ids = new ArrayList<>();
    for (int i = 0; i < 6; i++) ids.add(create("irradiance_sensor", null));
    try (var pool = Executors.newFixedThreadPool(6)) {
      List<Callable<Integer>> tasks = new ArrayList<>();
      for (String id : ids) tasks.add(() -> link(id, OTHER).getResponse().getStatus());
      for (var f : pool.invokeAll(tasks)) assertThat(f.get()).isEqualTo(200);
    }
    var seqs = ids.stream().map(this::seq).toList();
    assertThat(seqs).doesNotHaveDuplicates().allMatch(n -> n >= 1 && n <= 6);
  }

  @Test
  void 해제하면_그_설비의_알람을_해제한다() {
    String a = create("inverter", 10.0);
    link(a, PLANT);
    jdbc.update(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at)
        values (?, ?, 'comm_loss', 'critical', '시험 통신 두절', now() - interval '5 minutes')
        """,
        PLANT,
        a);
    assertThat(post("/api/devices/" + a + "/unlink", admin, Map.of())).hasStatusOk();
    assertThat(
            jdbc.queryForObject(
                "select count(*) from alarm where device_id = ? and resolved_at is null",
                Integer.class,
                a))
        .isZero();
    // 미연결 설비를 다시 해제해도 그대로
    assertThat(post("/api/devices/" + a + "/unlink", admin, Map.of())).hasStatusOk();
  }

  @Test
  void 목록은_그_발전소_설비와_미연결_설비_연결된_것_먼저() {
    String linked = create("inverter", 10.0);
    link(linked, PLANT);
    String elsewhere = create("inverter", 10.0);
    link(elsewhere, OTHER);

    var all = json(get("/api/devices?plantId=" + PLANT, admin));
    List<String> ids = new ArrayList<>();
    List<Boolean> isLinked = new ArrayList<>();
    all.forEach(d -> {
      ids.add(d.get("id").asString());
      isLinked.add(!d.get("plantId").isNull());
    });
    assertThat(ids).contains(linked, "INV-065", "SEN-021").doesNotContain(elsewhere);
    assertThat(isLinked.indexOf(false)).isEqualTo(isLinked.lastIndexOf(true) + 1);
    assertThat(ids.subList(0, isLinked.lastIndexOf(true) + 1)).isSorted();

    var unlinkedInverters =
        json(get("/api/devices?plantId=" + PLANT + "&type=inverter&link=unlinked", admin));
    unlinkedInverters.forEach(d -> {
      assertThat(d.get("type").asString()).isEqualTo("inverter");
      assertThat(d.get("plantId").isNull()).isTrue();
    });
    assertThat(unlinkedInverters.size()).isPositive();
  }

  @Test
  void 관리자만_없는_발전소와_설비는_404() {
    assertThat(get("/api/devices?plantId=p-narae1", customer)).hasStatus(403);
    assertThat(
            post("/api/devices", customer, Map.of("type", "inverter", "model", "x", "ratedKw", 1)))
        .hasStatus(403);
    assertThat(post("/api/devices/INV-065/unlink", customer, Map.of())).hasStatus(403);
    assertThat(get("/api/devices?plantId=p-none", admin)).hasStatus(404);
    var r = link("INV-999", PLANT);
    assertThat(r).hasStatus(404);
    assertThat(json(r).get("code").asString()).isEqualTo("DEVICE_NOT_FOUND");
    assertThat(link("INV-065", "p-none")).hasStatus(404);
  }
}
