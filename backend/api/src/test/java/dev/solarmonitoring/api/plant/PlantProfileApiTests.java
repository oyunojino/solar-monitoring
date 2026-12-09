package dev.solarmonitoring.api.plant;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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

/** 조회는 시드 발전소, 등록·수정은 이 테스트가 만든 발전소만 쓰고 끝나면 지운다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PlantProfileApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String operator;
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

  MvcTestResult send(String method, String uri, String token, Object body) {
    var req = method.equals("POST") ? mvc.post().uri(uri) : mvc.put().uri(uri);
    return req.header("Authorization", "Bearer " + token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(JsonMapper.shared().writeValueAsString(body))
        .exchange();
  }

  static Map<String, Object> input(String name, String region) {
    return Map.of(
        "name",
        name,
        "region",
        region,
        "capacityKw",
        120.5,
        "installedOn",
        "2024-05-01",
        "gridType",
        "low",
        "contract",
        Map.of("type", "fixed", "unitPrice", 160.2, "recWeight", 1.2));
  }

  String create(String name, String region) {
    var r = send("POST", "/api/plant-profiles?businessId=biz-narae", admin, input(name, region));
    assertThat(r).hasStatus(201);
    String id = json(r).get("id").asString();
    created.add(id);
    return id;
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
  }

  @AfterAll
  void cleanUp() {
    for (String id : created) jdbc.update("delete from plant where id = ?", id);
  }

  @Test
  void 목록은_볼_수_있는_발전소를_이름순으로_설비_요약과_함께() {
    var r = get("/api/plant-profiles?businessId=biz-gaon", operator);
    assertThat(r).hasStatusOk();
    var body = json(r);
    var names = new ArrayList<String>();
    body.get("items").forEach(p -> names.add(p.get("name").asString()));
    assertThat(names).containsExactly("들녘발전소", "바람골발전소", "햇살1발전소", "햇살2발전소");
    assertThat(body.get("provinces").toString()).isEqualTo("[\"경북\",\"전남\",\"전북\",\"충남\"]");

    JsonNode haessal1 = body.get("items").get(2);
    assertThat(haessal1.get("region").asString()).isEqualTo("전남 해남군");
    assertThat(haessal1.get("contract").get("type").asString()).isEqualTo("fixed");
    assertThat(haessal1.get("contract").get("unitPrice").asDouble()).isEqualTo(157.9);
    assertThat(haessal1.get("installedOn").asString()).isEqualTo("2022-04-15");
    JsonNode eq = haessal1.get("equipment");
    assertThat(eq.get("inverterCount").asInt()).isPositive();
    assertThat(eq.get("inverterKw").asDouble()).isPositive();
    assertThat(eq.get("sensorCount").asInt()).isPositive();
  }

  @Test
  void 이름_검색과_시도_필터() {
    var body = json(get("/api/plant-profiles?businessId=biz-gaon&q=햇살&province=전북", admin));
    assertThat(body.get("items")).hasSize(1);
    assertThat(body.get("items").get(0).get("id").asString()).isEqualTo("p-haessal2");
    // 시·도 선택지는 검색과 상관없이 전체
    assertThat(body.get("provinces").size()).isGreaterThan(1);
  }

  @Test
  void 볼_수_없는_사업자와_발전소는_403_없는_발전소는_404() {
    assertThat(get("/api/plant-profiles?businessId=biz-narae", operator)).hasStatus(403);
    assertThat(get("/api/plant-profiles/p-noeul", operator)).hasStatus(403);
    assertThat(get("/api/plant-profiles/p-narae1", customer)).hasStatusOk();
    var r = get("/api/plant-profiles/p-none", admin);
    assertThat(r).hasStatus(404);
    assertThat(json(r).get("code").asString()).isEqualTo("PLANT_NOT_FOUND");
  }

  @Test
  void 등록하면_RTU와_시뮬레이터_설정과_시도_대표_좌표를_만든다() {
    var r =
        send(
            "POST",
            "/api/plant-profiles?businessId=biz-narae",
            admin,
            input("  시험등록발전소 ", "제주 서귀포시"));
    assertThat(r).hasStatus(201);
    var body = json(r);
    String id = body.get("id").asString();
    created.add(id);
    assertThat(id).matches("p-\\d{4}");
    assertThat(body.get("name").asString()).isEqualTo("시험등록발전소");
    assertThat(body.get("businessId").asString()).isEqualTo("biz-narae");
    assertThat(body.get("gridType").asString()).isEqualTo("low");
    assertThat(body.get("capacityKw").asDouble()).isEqualTo(120.5);
    assertThat(body.get("equipment").get("inverterCount").asInt()).isZero();
    assertThat(body.get("equipment").get("mlpeModuleCount").isNull()).isTrue();

    var at = jdbc.queryForMap("select latitude, longitude from plant where id = ?", id);
    assertThat(at.get("latitude")).isEqualTo(33.49);
    assertThat(at.get("longitude")).isEqualTo(126.5);
    String rtu = jdbc.queryForObject("select name from rtu where plant_id = ?", String.class, id);
    assertThat(rtu).isEqualTo("RTU-" + id.substring(3));
    assertThat(
            jdbc.queryForObject(
                "select count(*) from sim_plant where plant_id = ?", Integer.class, id))
        .isEqualTo(1);
    // 관리자 목록에 보인다
    assertThat(get("/api/plant-profiles/" + id, admin)).hasStatusOk();
  }

  @Test
  void 수정하면_값이_바뀌고_시도가_바뀔_때만_좌표가_바뀐다() {
    String id = create("시험수정발전소", "전남 해남군");
    jdbc.update("update plant set latitude = 34.5 where id = ?", id);

    var same = new java.util.HashMap<>(input("시험수정발전소2", "전남 영암군"));
    same.put("contract", Map.of("type", "spot", "unitPrice", 999, "recWeight", 1.5));
    var r = send("PUT", "/api/plant-profiles/" + id, admin, same);
    assertThat(r).hasStatusOk();
    var body = json(r);
    assertThat(body.get("name").asString()).isEqualTo("시험수정발전소2");
    assertThat(body.get("contract").get("type").asString()).isEqualTo("spot");
    assertThat(body.get("contract").get("unitPrice").isNull()).isTrue();
    assertThat(body.get("contract").get("recWeight").asDouble()).isEqualTo(1.5);
    assertThat(jdbc.queryForObject("select latitude from plant where id = ?", Double.class, id))
        .isEqualTo(34.5);

    assertThat(send("PUT", "/api/plant-profiles/" + id, admin, input("시험수정발전소2", "경기 이천시")))
        .hasStatusOk();
    assertThat(jdbc.queryForObject("select latitude from plant where id = ?", Double.class, id))
        .isEqualTo(37.41);
    // 자기 이름은 그대로 저장할 수 있다
    assertThat(send("PUT", "/api/plant-profiles/" + id, admin, input("시험수정발전소2", "경기 이천시")))
        .hasStatusOk();
  }

  @Test
  void 입력_오류는_400_첫_오류_문구() {
    var dup = send("POST", "/api/plant-profiles?businessId=biz-gaon", admin, input("햇살1발전소", "전남"));
    assertThat(dup).hasStatus(400);
    assertThat(json(dup).get("code").asString()).isEqualTo("INVALID_INPUT");
    assertThat(json(dup).get("message").asString()).isEqualTo("이미 있는 발전소명입니다.");

    var bad = new java.util.HashMap<>(input("시험오류발전소", "전남"));
    bad.put("capacityKw", "많이");
    var r = send("POST", "/api/plant-profiles?businessId=biz-gaon", admin, bad);
    assertThat(r).hasStatus(400);
    assertThat(json(r).get("message").asString()).isEqualTo("값을 입력하세요.");

    bad.put("capacityKw", 20000);
    assertThat(
            json(send("POST", "/api/plant-profiles?businessId=biz-gaon", admin, bad))
                .get("message")
                .asString())
        .isEqualTo("0.1~10,000 kW 사이로 입력하세요.");

    String id = create("시험중복발전소", "전남 해남군");
    var taken = send("PUT", "/api/plant-profiles/" + id, admin, input("햇살2발전소", "전남"));
    assertThat(json(taken).get("message").asString()).isEqualTo("이미 있는 발전소명입니다.");
  }

  @Test
  void 등록과_수정은_관리자만() {
    assertThat(
            send(
                "POST",
                "/api/plant-profiles?businessId=biz-gaon",
                operator,
                input("시험권한발전소", "전남")))
        .hasStatus(403);
    assertThat(
            send("POST", "/api/plant-profiles?businessId=biz-none", admin, input("시험권한발전소", "전남")))
        .hasStatus(403);
    assertThat(send("PUT", "/api/plant-profiles/p-narae1", customer, input("시험권한발전소", "전남")))
        .hasStatus(403);
    assertThat(send("PUT", "/api/plant-profiles/p-none", admin, input("시험권한발전소", "전남")))
        .hasStatus(404);
  }
}
