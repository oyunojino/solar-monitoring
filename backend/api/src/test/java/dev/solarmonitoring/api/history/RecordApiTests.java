package dev.solarmonitoring.api.history;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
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

/** 알람은 나래솔라 발전소(다른 테스트가 쓰지 않음)에, 제어 기록은 햇살1·노을·나래1에 넣는다. 노을 제어는 테스트용 운영자(u-test-op)가 요청했다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RecordApiTests {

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

  JsonNode json(String uri, String token) {
    var r = get(uri, token);
    assertThat(r).hasStatusOk();
    return JsonMapper.shared().readTree(r.getResponse().getContentAsByteArray());
  }

  void alarm(
      String plant,
      String device,
      String type,
      String level,
      String message,
      String at,
      String resolvedAt,
      boolean acked) {
    jdbc.update(
        """
        insert into alarm (plant_id, device_id, type, level, message, detail, occurred_at, resolved_at,
          ack_by, ack_at, ack_memo)
        values (?, ?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz, ?, ?::timestamptz, ?)
        """,
        plant,
        device,
        type,
        level,
        message,
        device == null ? "정전 감지" : null,
        at,
        resolvedAt,
        acked ? "u-admin" : null,
        acked ? "2026-03-11T09:10:00+09:00" : null,
        acked ? "현장 확인" : null);
  }

  void control(
      String plant,
      String device,
      String user,
      String item,
      String setting,
      String status,
      String at) {
    jdbc.update(
        """
        insert into control_request (plant_id, device_id, requested_by, item, setting, status,
          requested_at, finished_at)
        values (?, ?, ?, ?, ?::jsonb, ?, ?::timestamptz,
          case when ? in ('requested', 'sending') then null else ?::timestamptz + interval '30 seconds' end)
        """,
        plant,
        device,
        user,
        item,
        setting,
        status,
        at,
        status,
        at);
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    alarm(
        "p-narae1",
        "INV-048",
        "comm_loss",
        "warning",
        "INV-01 통신 두절",
        "2026-03-10T10:00:00+09:00",
        null,
        false);
    alarm(
        "p-narae1",
        null,
        "grid_fault",
        "critical",
        "계통 이상",
        "2026-03-11T09:00:00+09:00",
        "2026-03-11T09:30:00+09:00",
        true);
    alarm(
        "p-gangbyeon",
        "INV-053",
        "low_generation",
        "info",
        "INV-01 발전 저하",
        "2026-03-12T12:00:00+09:00",
        null,
        false);
    alarm(
        "p-gangbyeon",
        "INV-053",
        "inverter_fault",
        "critical",
        "INV-01 인버터 고장",
        "2026-02-01T12:00:00+09:00",
        "2026-02-01T13:00:00+09:00",
        false);
    for (int i = 0; i < 25; i++) {
      alarm(
          "p-gangbyeon",
          "INV-054",
          "low_generation",
          "info",
          "INV-02 발전 저하",
          "2025-12-%02dT12:00:00+09:00".formatted(i + 1),
          "2025-12-%02dT13:00:00+09:00".formatted(i + 1),
          false);
    }

    jdbc.update(
        """
        insert into app_user (id, login_id, password_hash, name, role, phone, email, business_id)
        values ('u-test-op', 'test-op', 'x', '박운영', 'operator', '010-0000-0009', 'op9@example.com', 'biz-gaon')
        on conflict do nothing
        """);
    control(
        "p-haessal1",
        "INV-001",
        "u-operator",
        "active_power",
        "{\"kind\":\"percent\",\"value\":80}",
        "success",
        "2026-03-10T10:00:00+09:00");
    control(
        "p-haessal1",
        "INV-002",
        "u-admin",
        "inverter_stop",
        null,
        "failure",
        "2026-03-11T10:00:00+09:00");
    control(
        "p-haessal1",
        "INV-003",
        "u-admin",
        "iv_scan",
        null,
        "completed",
        "2026-03-12T10:00:00+09:00");
    control(
        "p-haessal1",
        "INV-004",
        "u-operator",
        "reactive_power",
        "{\"kind\":\"kvar\",\"value\":5}",
        "sending",
        "2026-03-12T11:00:00+09:00");
    control(
        "p-noeul",
        "INV-032",
        "u-test-op",
        "power_factor",
        "{\"kind\":\"power_factor\",\"mode\":\"lagging\",\"value\":0.95}",
        "timeout",
        "2026-03-13T10:00:00+09:00");
    control(
        "p-narae1",
        "INV-048",
        "u-admin",
        "inverter_start",
        null,
        "success",
        "2026-03-10T11:00:00+09:00");
  }

  @Test
  void 알람_이력은_최신순이고_필터를_적용한다() {
    String base = "/api/alarms?businessId=biz-narae&from=2026-03-01&to=2026-03-31";
    var all = json(base, customer);
    assertThat(all.get("total").asLong()).isEqualTo(3);
    assertThat(all.get("size").asInt()).isEqualTo(20);
    var items = all.get("items");
    assertThat(items.get(0).get("plantName").asString()).isEqualTo("강변발전소");
    assertThat(items.get(0).get("inverterName").asString()).isEqualTo("INV-01");
    assertThat(items.get(0).get("acknowledged").asBoolean()).isFalse();
    assertThat(items.get(0).get("ack").isNull()).isTrue();
    var grid = items.get(1);
    assertThat(grid.get("inverterName").isNull()).isTrue();
    assertThat(grid.get("detail").asString()).isEqualTo("정전 감지");
    assertThat(grid.get("ack").get("by").asString()).isEqualTo("김관리");
    assertThat(grid.get("ack").get("memo").asString()).isEqualTo("현장 확인");
    assertThat(grid.get("resolvedAt").asString()).isEqualTo("2026-03-11T00:30:00Z");

    assertThat(json(base + "&level=critical", customer).get("total").asLong()).isEqualTo(1);
    assertThat(json(base + "&ack=acked", customer).get("total").asLong()).isEqualTo(1);
    assertThat(json(base + "&ack=unacked", customer).get("total").asLong()).isEqualTo(2);
    assertThat(
            json(base + "&type=comm_loss", customer).get("items").get(0).get("message").asString())
        .isEqualTo("INV-01 통신 두절");
    assertThat(json(base + "&plantId=p-gangbyeon", customer).get("total").asLong()).isEqualTo(1);
  }

  @Test
  void 알람_페이지() {
    String base =
        "/api/alarms?businessId=biz-narae&from=2025-12-01&to=2025-12-31&plantId=p-gangbyeon";
    var p1 = json(base, admin);
    assertThat(p1.get("total").asLong()).isEqualTo(25);
    assertThat(p1.get("items").size()).isEqualTo(20);
    assertThat(p1.get("items").get(0).get("occurredAt").asString())
        .isEqualTo("2025-12-25T03:00:00Z");
    var p2 = json(base + "&page=2", admin);
    assertThat(p2.get("page").asInt()).isEqualTo(2);
    assertThat(p2.get("items").size()).isEqualTo(5);
  }

  @Test
  void 안_읽은_수와_최근_알람() {
    var count = json("/api/alarms/unread-count?businessId=biz-narae", customer);
    assertThat(count.get("total").asLong()).isEqualTo(28);
    assertThat(count.get("critical").asLong()).isEqualTo(1);
    assertThat(count.get("warning").asLong()).isEqualTo(1);
    assertThat(count.get("info").asLong()).isEqualTo(26);

    var recent = json("/api/alarms/recent?businessId=biz-narae&limit=2", customer);
    assertThat(recent.size()).isEqualTo(2);
    assertThat(recent.get(0).get("message").asString()).isEqualTo("INV-01 발전 저하");
    assertThat(recent.get(1).get("message").asString()).isEqualTo("INV-01 통신 두절");
    assertThat(json("/api/alarms/recent?businessId=biz-narae", customer).size()).isEqualTo(10);
  }

  @Test
  void 제어_이력은_끝난_요청만_최신순() {
    String base = "/api/controls?businessId=biz-gaon&from=2026-03-01&to=2026-03-31";
    var all = json(base, admin);
    assertThat(all.get("total").asLong()).isEqualTo(4); // 처리 중 1건 제외, 나래1은 다른 사업자
    var first = all.get("items").get(0);
    assertThat(first.get("plantName").asString()).isEqualTo("노을발전소");
    assertThat(first.get("requester").get("name").asString()).isEqualTo("박운영");
    assertThat(first.get("setting").get("mode").asString()).isEqualTo("lagging");
    assertThat(first.get("result").asString()).isEqualTo("timeout");
    var last = all.get("items").get(3);
    assertThat(last.get("inverterName").asString()).isEqualTo("INV-01");
    assertThat(last.get("setting").get("value").asInt()).isEqualTo(80);
    assertThat(all.get("items").get(1).get("setting").isNull()).isTrue();

    assertThat(json(base, operator).get("total").asLong()).isEqualTo(3);
    assertThat(json(base + "&result=completed", admin).get("items").get(0).get("item").asString())
        .isEqualTo("iv_scan");
    assertThat(json(base + "&requesterId=u-operator", admin).get("total").asLong()).isEqualTo(1);
    assertThat(json(base + "&inverterId=INV-002", admin).get("total").asLong()).isEqualTo(1);
    assertThat(json(base + "&plantId=p-noeul", admin).get("total").asLong()).isEqualTo(1);
  }

  @Test
  void 요청자는_조회_범위에서_제어를_요청한_사용자() {
    var forAdmin = json("/api/controls/requesters", admin);
    assertThat(forAdmin.findValuesAsString("name")).containsExactly("김관리", "박운영", "이운영");
    var forOperator = json("/api/controls/requesters", operator);
    assertThat(forOperator.findValuesAsString("id")).containsExactly("u-admin", "u-operator");
  }

  @Test
  void 마이페이지() {
    var p = json("/api/me/profile", customer);
    assertThat(p.get("account").get("loginId").asString()).isEqualTo("customer");
    assertThat(p.get("account").get("role").asString()).isEqualTo("customer");
    assertThat(p.get("account").get("email").asString()).isEqualTo("customer@example.com");
    assertThat(p.get("account").get("businessName").asString()).isEqualTo("나래솔라(가상)");
    assertThat(p.get("business").get("registrationNo").asString()).isEqualTo("000-00-00002");
    assertThat(p.get("business").get("kind").asString()).isEqualTo("개인");
    assertThat(json("/api/me/profile", admin).get("business").get("id").asString())
        .isEqualTo("biz-gaon");
  }

  @Test
  void 기간_오류와_권한() {
    assertThat(get("/api/alarms?businessId=biz-narae&from=2025-01-01&to=2026-03-01", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("RANGE_TOO_LONG");
    assertThat(get("/api/alarms?businessId=biz-narae&from=2026-03-02&to=2026-03-01", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_RANGE");
    assertThat(get("/api/controls?businessId=biz-gaon&from=x&to=2026-03-01", admin))
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_RANGE");
    assertThat(get("/api/alarms?businessId=biz-gaon&from=2026-03-01&to=2026-03-31", customer))
        .hasStatus(403);
    assertThat(
            get(
                "/api/alarms?businessId=biz-narae&from=2026-03-01&to=2026-03-31&plantId=p-pureundeul",
                customer))
        .hasStatus(403);
    assertThat(get("/api/alarms/unread-count?businessId=biz-gaon", customer)).hasStatus(403);
    assertThat(get("/api/alarms/recent?businessId=biz-gaon", customer)).hasStatus(403);
    assertThat(get("/api/controls?businessId=biz-narae&from=2026-03-01&to=2026-03-31", customer))
        .hasStatus(403);
    assertThat(get("/api/controls/requesters", customer)).hasStatus(403);
    assertThat(
            get(
                "/api/controls?businessId=biz-gaon&from=2026-03-01&to=2026-03-31&plantId=p-noeul",
                operator))
        .hasStatus(403);
  }
}
