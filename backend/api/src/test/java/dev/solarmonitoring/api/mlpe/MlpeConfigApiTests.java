package dev.solarmonitoring.api.mlpe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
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

/** 저장은 이 테스트가 만든 MLPE 발전소(biz-narae)에만 하고 끝나면 지운다. 조회는 시드 발전소도 쓴다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MlpeConfigApiTests {

  static final String PLANT = "p-mlpeedit";

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;

  String admin;
  String customer;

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

  MvcTestResult put(String token, Object body) {
    return mvc.put()
        .uri("/api/mlpe/plants/" + PLANT + "/config")
        .header("Authorization", "Bearer " + token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(JsonMapper.shared().writeValueAsString(body))
        .exchange();
  }

  static Map<String, Object> zone(String id, String name, int rows, int cols) {
    return Map.of("id", id, "name", name, "rows", rows, "cols", cols);
  }

  static Map<String, Object> string(String zoneId, int[]... cells) {
    return Map.of(
        "zoneId",
        zoneId,
        "cells",
        java.util.Arrays.stream(cells).map(c -> Map.of("row", c[0], "col", c[1])).toList());
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    customer = login("customer");
    jdbc.update(
        """
        insert into plant (id, business_id, name, region, latitude, longitude, capacity_kw,
          installed_on, grid_type, contract_type, unit_price, rec_weight)
        values (?, 'biz-narae', 'MLPE편집시험', '전남 해남군', 34.8, 126.9, 10, '2024-01-01', 'high',
          'spot', null, 1)
        """,
        PLANT);
    jdbc.update(
        "insert into mlpe_layout (plant_id, rated_w, string_count) values (?, 450, 1)", PLANT);
    jdbc.update(
        "insert into mlpe_zone (plant_id, id, name, rows, cols, sort_order) values (?, 'z1', '가', 1, 2, 1)",
        PLANT);
    jdbc.update(
        """
        insert into mlpe_module (plant_id, id, no, zone_id, row_no, col_no, string_no, string_order)
        values (?, 'M01', 1, 'z1', 0, 0, 1, 1), (?, 'M02', 2, 'z1', 0, 1, 1, 2)
        """,
        PLANT,
        PLANT);
  }

  @AfterAll
  void cleanUp() {
    jdbc.update("delete from plant where id = ?", PLANT);
  }

  @Test
  void 시드_구성_조회() {
    var r = get("/api/mlpe/plants/p-gangbyeon/config", admin);
    assertThat(r).hasStatusOk();
    var body = json(r);
    assertThat(body.get("plantId").asString()).isEqualTo("p-gangbyeon");
    assertThat(body.get("ratedW").asInt()).isEqualTo(550);
    assertThat(body.get("zones").size()).isEqualTo(3);
    assertThat(body.get("modules").get(0).get("id").asString()).isEqualTo("M01");
  }

  @Test
  void 저장하면_구역과_모듈을_바꾸고_번호를_다시_매긴다() {
    var draft =
        Map.of(
            "zones", List.of(zone("z1", " 동쪽 ", 2, 3), zone("z9", "서쪽", 1, 2)),
            "strings",
                List.of(
                    string("z9", new int[] {0, 1}, new int[] {0, 0}),
                    Map.of("zoneId", "z1", "cells", List.of()),
                    string("z1", new int[] {1, 2}, new int[] {0, 0}, new int[] {0, 1})));
    var r = put(admin, draft);
    assertThat(r).hasStatusOk();
    var body = json(r);
    assertThat(body.get("ratedW").asInt()).isEqualTo(450);
    assertThat(body.get("stringCount").asInt()).isEqualTo(2);
    assertThat(body.get("zones").get(0).get("name").asString()).isEqualTo("동쪽");
    assertThat(body.get("zones").get(1).get("id").asString()).isEqualTo("z9");
    // 구역 순서 → 행 → 열: z1(0,0) z1(0,1) z1(1,2) z9(0,0) z9(0,1)
    var m = body.get("modules");
    assertThat(m.size()).isEqualTo(5);
    assertThat(m.get(0).toString())
        .isEqualTo(
            "{\"id\":\"M01\",\"no\":1,\"zoneId\":\"z1\",\"row\":0,\"col\":0,\"stringNo\":2,\"order\":2}");
    assertThat(m.get(2).get("order").asInt()).isEqualTo(1);
    assertThat(m.get(3).get("id").asString()).isEqualTo("M04");
    assertThat(m.get(3).get("stringNo").asInt()).isEqualTo(1);
    assertThat(m.get(3).get("order").asInt()).isEqualTo(2);

    // 다시 읽어도 같다
    assertThat(json(get("/api/mlpe/plants/" + PLANT + "/config", admin))).isEqualTo(body);
    // 기존 MLPE 조회도 새 구성을 쓴다
    assertThat(json(get("/api/mlpe/plants/" + PLANT + "/layout", admin)).get("modules").size())
        .isEqualTo(5);
  }

  @Test
  void 잘못된_구성은_400_저장하지_않는다() {
    var before = json(get("/api/mlpe/plants/" + PLANT + "/config", admin));
    var empty = put(admin, Map.of("zones", List.of(), "strings", List.of()));
    assertThat(empty).hasStatus(400);
    assertThat(json(empty).get("code").asString()).isEqualTo("INVALID_INPUT");
    assertThat(json(empty).get("message").asString()).isEqualTo("구역이 하나 이상 있어야 합니다.");

    var twice =
        put(
            admin,
            Map.of(
                "zones", List.of(zone("z1", "가", 1, 2)),
                "strings",
                    List.of(string("z1", new int[] {0, 0}), string("z1", new int[] {0, 0}))));
    assertThat(json(twice).get("message").asString()).isEqualTo("한 칸이 두 번 연결되었습니다.");

    var outside =
        put(
            admin,
            Map.of(
                "zones",
                List.of(zone("z1", "가", 1, 2)),
                "strings",
                List.of(string("z1", new int[] {1, 0}))));
    assertThat(json(outside).get("message").asString()).isEqualTo("격자 밖 모듈이 있습니다.");

    var big = put(admin, Map.of("zones", List.of(zone("z1", "가", 9, 2)), "strings", List.of()));
    assertThat(json(big).get("message").asString()).isEqualTo("격자는 행 1~8, 열 1~12입니다.");

    var sameName =
        put(
            admin,
            Map.of(
                "zones",
                List.of(zone("z1", "가", 1, 2), zone("z2", "가 ", 1, 2)),
                "strings",
                List.of()));
    assertThat(json(sameName).get("message").asString()).isEqualTo("구역명이 비었거나 중복되었습니다.");

    assertThat(json(get("/api/mlpe/plants/" + PLANT + "/config", admin))).isEqualTo(before);
  }

  @Test
  void 관리자만_MLPE가_없으면_404() {
    assertThat(get("/api/mlpe/plants/p-gangbyeon/config", customer)).hasStatus(403);
    assertThat(put(customer, Map.of("zones", List.of(zone("z1", "가", 1, 1)), "strings", List.of())))
        .hasStatus(403);
    var none = get("/api/mlpe/plants/p-noeul/config", admin);
    assertThat(none).hasStatus(404);
    assertThat(json(none).get("code").asString()).isEqualTo("MLPE_NOT_FOUND");
    assertThat(get("/api/mlpe/plants/p-none/config", admin)).hasStatus(404);
  }
}
