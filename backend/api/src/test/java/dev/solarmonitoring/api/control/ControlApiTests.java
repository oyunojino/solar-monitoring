package dev.solarmonitoring.api.control;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import dev.solarmonitoring.domain.control.ControlCommand;
import dev.solarmonitoring.domain.control.ControlReply;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.function.Predicate;
import org.apache.kafka.clients.consumer.Consumer;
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
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 나래1발전소(biz-narae, 운영자 담당 아님)에서 관리자가 요청한다. 시뮬레이터 대신 테스트가 control-commands를 읽고 control-results로
 * 답한다.
 *
 * <ul>
 *   <li>INV-048: 성공·기동정지 흐름, 설정값 검사
 *   <li>INV-049: 처리 중 차단
 *   <li>INV-050: 동시 요청
 *   <li>INV-051: 시간초과
 *   <li>INV-052: 계측 없음(통신 비정상)
 * </ul>
 *
 * IV 스캔은 푸른들발전소(biz-narae)의 INV-057(스캔 흐름), INV-058(스캔 없음), INV-059(운전 정지), INV-060(정지 명령),
 * INV-061(제한시간)을 쓴다.
 */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ControlApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired KafkaTemplate<String, String> kafka;
  @Autowired ConsumerFactory<String, String> consumers;
  @Autowired ControlTimeouts timeouts;
  @Autowired JsonMapper json;

  Consumer<String, String> commands;
  final List<ControlCommand> received = new ArrayList<>();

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
    return json.readTree(r.getResponse().getContentAsByteArray()).get("accessToken").asString();
  }

  MvcTestResult post(String uri, String token, String body) {
    return mvc.post()
        .uri(uri)
        .header("Authorization", "Bearer " + token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body)
        .exchange();
  }

  MvcTestResult get(String uri, String token) {
    return mvc.get().uri(uri).header("Authorization", "Bearer " + token).exchange();
  }

  JsonNode body(MvcTestResult r) {
    return json.readTree(r.getResponse().getContentAsByteArray());
  }

  MvcTestResult control(String inverter, String item, String setting) {
    return post(
        "/api/controls",
        admin,
        "{\"inverterId\":\"%s\",\"item\":\"%s\",\"setting\":%s}"
            .formatted(inverter, item, setting));
  }

  /** 제어 요청이 202로 받아들여지면 ID */
  long accepted(String inverter, String item, String setting) {
    var r = control(inverter, item, setting);
    assertThat(r).hasStatus(202);
    var b = body(r);
    assertThat(b.get("status").asString()).isEqualTo("requested");
    return Long.parseLong(b.get("id").asString());
  }

  /** 명령을 받을 때까지 읽는다. */
  ControlCommand command(long id) {
    long until = System.nanoTime() + Duration.ofSeconds(15).toNanos();
    while (System.nanoTime() < until) {
      for (var rec : commands.poll(Duration.ofMillis(200))) {
        received.add(json.readValue(rec.value(), ControlCommand.class));
      }
      var found = received.stream().filter(c -> c.controlId() == id).findFirst();
      if (found.isPresent()) return found.get();
    }
    throw new AssertionError("명령이 오지 않음: " + id);
  }

  void reply(ControlCommand c, String status) {
    var r = new ControlReply(c.controlId(), c.plantId(), c.deviceId(), status, Instant.now(), null);
    kafka.send(ControlReply.TOPIC, c.plantId(), json.writeValueAsString(r));
  }

  String status(long id) {
    return jdbc.queryForObject("select status from control_request where id = ?", String.class, id);
  }

  /** 상태가 조건을 만족할 때까지 기다린다. */
  String await(long id, Predicate<String> done) throws InterruptedException {
    long until = System.nanoTime() + Duration.ofSeconds(15).toNanos();
    String s = status(id);
    while (!done.test(s) && System.nanoTime() < until) {
      Thread.sleep(100);
      s = status(id);
    }
    return s;
  }

  @BeforeAll
  void setUp() {
    admin = login("admin");
    operator = login("operator");
    customer = login("customer");
    commands = consumers.createConsumer("control-api-test", null);
    commands.subscribe(List.of(ControlCommand.TOPIC));
    // 최근 15분 계측(5분마다): 유효전력 90 kW, DC 140 A. INV-052는 없음
    Instant lastStart = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(360);
    for (int i = 0; i < 3; i++) {
      Instant t = lastStart.minusSeconds(300L * i);
      for (String dev : List.of("INV-048", "INV-049", "INV-050", "INV-051")) {
        jdbc.update(
            """
            insert into inverter_measurement values (?, ?, 'p-narae1', 90, 0.5, 380, 380, 380, 90,
              90, 90, 650, 140, 30, 5000, 7.5, ?)
            """,
            Timestamp.from(t),
            dev,
            Timestamp.from(t.plusSeconds(312)));
      }
      jdbc.update(
          "insert into sensor_measurement values (?, 'SEN-015', 'p-narae1', 720, null, ?)",
          Timestamp.from(t),
          Timestamp.from(t.plusSeconds(312)));
      for (String dev : List.of("INV-057", "INV-058", "INV-059", "INV-060")) {
        boolean idle = dev.equals("INV-059");
        jdbc.update(
            """
            insert into inverter_measurement values (?, ?, 'p-pureundeul', ?, 0.5, 380, 380, 380,
              90, 90, 90, 650, ?, 30, 5000, 7.5, ?)
            """,
            Timestamp.from(t),
            dev,
            idle ? 0 : 90,
            idle ? 0.3 : 140,
            Timestamp.from(t.plusSeconds(312)));
      }
      jdbc.update(
          "insert into sensor_measurement values (?, 'SEN-019', 'p-pureundeul', 720, null, ?)",
          Timestamp.from(t),
          Timestamp.from(t.plusSeconds(312)));
    }
    jdbc.update(
        """
        insert into control_request (plant_id, device_id, requested_by, item, status, requested_at,
          finished_at)
        values ('p-pureundeul', 'INV-060', 'u-admin', 'inverter_stop', 'success', now(), now())
        """);
  }

  @AfterAll
  void tearDown() {
    commands.close();
  }

  @Test
  void 제어를_요청하면_명령을_보내고_결과를_기록한다() throws Exception {
    long id = accepted("INV-048", "active_power", "{\"kind\":\"percent\",\"value\":80}");
    var c = command(id);
    assertThat(c.deviceId()).isEqualTo("INV-048");
    assertThat(c.item()).isEqualTo("active_power");
    assertThat(c.setting().kind()).isEqualTo("percent");
    assertThat(c.setting().value()).isEqualTo(80.0);
    assertThat(await(id, "sending"::equals)).isEqualTo("sending");
    reply(c, ControlReply.SUCCESS);
    assertThat(await(id, "success"::equals)).isEqualTo("success");

    var view = body(get("/api/controls/" + id, admin));
    assertThat(view.get("status").asString()).isEqualTo("success");
    assertThat(view.get("finishedAt").isNull()).isFalse();
    assertThat(view.get("inverterName").asString()).isEqualTo("INV-01");
    assertThat(view.get("setting").toString()).isEqualTo("{\"kind\":\"percent\",\"value\":80.0}");
    // 이력에도 남는다.
    var history =
        body(
            get(
                "/api/controls?businessId=biz-narae&from=2026-01-01&to=2099-12-31"
                        .replace("2099-12-31", java.time.LocalDate.now().toString())
                    + "&inverterId=INV-048",
                admin));
    assertThat(history.get("total").asLong()).isGreaterThanOrEqualTo(1);

    // 기동·정지: 운전 중이면 정지만, 정지하면 기동만
    assertThat(control("INV-048", "inverter_start", "null"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_STATE");
    long stop = accepted("INV-048", "inverter_stop", "null");
    var stopCmd = command(stop);
    assertThat(stopCmd.setting()).isNull();
    reply(stopCmd, ControlReply.SUCCESS);
    assertThat(await(stop, "success"::equals)).isEqualTo("success");
    assertThat(
            body(get("/api/plants/p-narae1/control", admin))
                .get("inverters")
                .get(0)
                .get("stopped")
                .asBoolean())
        .isTrue();
    assertThat(control("INV-048", "inverter_stop", "null")).hasStatus(409);
    long start = accepted("INV-048", "inverter_start", "null");
    reply(command(start), ControlReply.FAILURE);
    assertThat(await(start, "failure"::equals)).isEqualTo("failure");
    assertThat(
            body(get("/api/plants/p-narae1/control", admin))
                .get("inverters")
                .get(0)
                .get("stopped")
                .asBoolean())
        .isTrue();
    long again = accepted("INV-048", "inverter_start", "null");
    reply(command(again), ControlReply.SUCCESS);
    assertThat(await(again, "success"::equals)).isEqualTo("success");
  }

  @Test
  void 설정값이_범위를_벗어나면_400() {
    for (String[] bad :
        new String[][] {
          {"active_power", "{\"kind\":\"percent\",\"value\":101}"},
          {"active_power", "{\"kind\":\"percent\",\"value\":50.5}"},
          {"active_power", "{\"kind\":\"percent\",\"value\":\"80\"}"},
          {"active_power", "{\"kind\":\"kvar\",\"value\":10}"},
          {"reactive_power", "{\"kind\":\"kvar\",\"value\":43.6}"}, // 한계 43.5
          {"power_factor", "{\"kind\":\"power_factor\",\"mode\":\"lagging\",\"value\":0.89}"},
          {"power_factor", "{\"kind\":\"power_factor\",\"value\":0.95}"},
          {"active_power", "null"},
          {"iv_scan", "null"},
          {"reboot", "null"},
          {"inverter_stop", "{\"kind\":\"mppt\"}"},
        }) {
      assertThat(control("INV-048", bad[0], bad[1]))
          .as(bad[0] + " " + bad[1])
          .hasStatus(400)
          .bodyJson()
          .extractingPath("$.code")
          .isEqualTo("INVALID_SETTING");
    }
  }

  @Test
  void 처리_중이면_제어와_스캔을_막는다() throws Exception {
    long id =
        accepted(
            "INV-049",
            "power_factor",
            "{\"kind\":\"power_factor\",\"mode\":\"leading\",\"value\":0.95}");
    assertThat(command(id).setting().mode()).isEqualTo("leading");
    assertThat(control("INV-049", "active_power", "{\"kind\":\"mppt\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("CONTROL_PENDING");
    assertThat(post("/api/iv-scans", admin, "{\"inverterId\":\"INV-049\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("CONTROL_PENDING");
    var screen = body(get("/api/plants/p-narae1/control", admin));
    assertThat(screen.get("inverters").get(1).get("pending").get("id").asString())
        .isEqualTo(String.valueOf(id));
  }

  @Test
  void 동시에_요청해도_하나만_남는다() throws Exception {
    List<Callable<Integer>> calls = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      calls.add(() ->
          control("INV-050", "active_power", "{\"kind\":\"percent\",\"value\":50}")
              .getResponse()
              .getStatus());
    }
    List<Integer> statuses = new ArrayList<>();
    try (var pool = Executors.newFixedThreadPool(8)) {
      for (var f : pool.invokeAll(calls)) statuses.add(f.get());
    }
    assertThat(statuses).containsOnly(202, 409);
    assertThat(statuses.stream().filter(s -> s == 202)).hasSize(1);
    assertThat(
            jdbc.queryForObject(
                "select count(*) from control_request where device_id = 'INV-050'", Long.class))
        .isEqualTo(1);
  }

  @Test
  void 시간초과_30초가_지나면_timeout_늦은_결과는_무시한다() throws Exception {
    Long id =
        jdbc.queryForObject(
            """
            insert into control_request (plant_id, device_id, requested_by, item, setting, status, requested_at)
            values ('p-narae1', 'INV-051', 'u-admin', 'active_power', '{"kind":"mppt"}', 'sending',
              now() - interval '31 seconds') returning id
            """,
            Long.class);
    timeouts.expire();
    assertThat(status(id)).isEqualTo("timeout");
    assertThat(
            jdbc.queryForObject(
                "select finished_at - requested_at = interval '30 seconds' from control_request where id = ?",
                Boolean.class,
                id))
        .isTrue();
    reply(
        new ControlCommand(id, "p-narae1", "INV-051", "active_power", null, Instant.now()),
        ControlReply.SUCCESS);
    Thread.sleep(1500);
    assertThat(status(id)).isEqualTo("timeout");
  }

  @Test
  void 권한_통신_비정상_없는_요청() {
    assertThat(control("INV-052", "active_power", "{\"kind\":\"mppt\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVERTER_OLD");
    assertThat(
            post(
                "/api/controls",
                operator,
                "{\"inverterId\":\"INV-048\",\"item\":\"active_power\",\"setting\":{\"kind\":\"mppt\"}}"))
        .hasStatus(403);
    assertThat(
            post(
                "/api/controls",
                customer,
                "{\"inverterId\":\"INV-048\",\"item\":\"active_power\",\"setting\":{\"kind\":\"mppt\"}}"))
        .hasStatus(403);
    assertThat(control("INV-999", "active_power", "{\"kind\":\"mppt\"}"))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVERTER_NOT_FOUND");
    assertThat(control("SEN-015", "active_power", "{\"kind\":\"mppt\"}")).hasStatus(404);
    assertThat(get("/api/controls/abc", admin)).hasStatus(404);
    assertThat(get("/api/controls/999999999", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("CONTROL_NOT_FOUND");
  }

  @Test
  void IV_스캔은_대기_진행_완료를_기록하고_곡선을_남긴다() throws Exception {
    var r = post("/api/iv-scans", admin, "{\"inverterId\":\"INV-057\"}");
    assertThat(r).hasStatus(202);
    var created = body(r);
    assertThat(created.get("status").asString()).isEqualTo("waiting");
    assertThat(created.get("inverterName").asString()).isEqualTo("INV-01");
    long id = Long.parseLong(created.get("id").asString());
    var c = command(id);
    assertThat(c.item()).isEqualTo("iv_scan");
    assertThat(c.setting()).isNull();
    // 스캔은 보내도 대기 그대로
    Thread.sleep(300);
    assertThat(status(id)).isEqualTo("waiting");

    kafka.send(
        ControlReply.TOPIC,
        c.plantId(),
        json.writeValueAsString(
            new ControlReply(
                id, c.plantId(), c.deviceId(), ControlReply.RUNNING, Instant.now(), null)));
    assertThat(await(id, "running"::equals)).isEqualTo("running");
    assertThat(
            body(get("/api/plants/p-pureundeul/control", admin))
                .get("inverters")
                .get(0)
                .get("pendingScan")
                .get("status")
                .asString())
        .isEqualTo("running");

    List<ControlReply.IvString> strings = new ArrayList<>();
    for (int k = 1; k <= 12; k++) {
      strings.add(
          new ControlReply.IvString(
              k, k, List.of(new ControlReply.IvPoint(0, 8.5), new ControlReply.IvPoint(820, 0))));
    }
    Instant scannedAt = Instant.parse("2026-06-01T03:00:30Z");
    kafka.send(
        ControlReply.TOPIC,
        c.plantId(),
        json.writeValueAsString(
            new ControlReply(
                id,
                c.plantId(),
                c.deviceId(),
                ControlReply.COMPLETED,
                Instant.now(),
                new ControlReply.IvScanData(scannedAt, 780, strings))));
    assertThat(await(id, "completed"::equals)).isEqualTo("completed");

    var scan = body(get("/api/iv-scans/" + id, admin));
    assertThat(scan.get("status").asString()).isEqualTo("completed");
    assertThat(scan.get("finishedAt").isNull()).isFalse();
    var json = assertThat(get("/api/inverters/INV-057/strings", admin)).bodyJson();
    json.extractingPath("$.inverterId").isEqualTo("INV-057");
    json.extractingPath("$.scan.id").isEqualTo(String.valueOf(id));
    json.extractingPath("$.scan.at").isEqualTo("2026-06-01T03:00:30Z");
    json.extractingPath("$.scan.irradianceWm2").isEqualTo(780.0);
    json.extractingPath("$.strings.length()").isEqualTo(12);
    json.extractingPath("$.strings[0].no").isEqualTo("S-001");
    json.extractingPath("$.strings[0].name").isEqualTo("스트링 1");
    json.extractingPath("$.strings[0].points[0].i").isEqualTo(8.5);
    json.extractingPath("$.strings[0].points[1].v").isEqualTo(820.0);
    // 이력에는 완료로
    assertThat(
            jdbc.queryForObject(
                "select count(*) from iv_scan_string where control_id = ?", Long.class, id))
        .isEqualTo(12);
  }

  @Test
  void IV_스캔_조건과_권한() {
    assertThat(post("/api/iv-scans", admin, "{\"inverterId\":\"INV-059\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("SCAN_CONDITIONS");
    var stopped = post("/api/iv-scans", admin, "{\"inverterId\":\"INV-060\"}");
    assertThat(stopped)
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.message")
        .isEqualTo("정지한 인버터는 스캔할 수 없습니다.");
    assertThat(post("/api/iv-scans", admin, "{\"inverterId\":\"INV-061\"}"))
        .hasStatus(409)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVERTER_OLD");
    assertThat(post("/api/iv-scans", customer, "{\"inverterId\":\"INV-057\"}")).hasStatus(403);
    assertThat(post("/api/iv-scans", operator, "{\"inverterId\":\"INV-057\"}")).hasStatus(403);
    assertThat(post("/api/iv-scans", admin, "{}")).hasStatus(404);
    assertThat(get("/api/iv-scans/999999999", admin))
        .hasStatus(404)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("SCAN_NOT_FOUND");
    assertThat(get("/api/inverters/INV-057/strings", customer)).hasStatus(403);
    assertThat(get("/api/inverters/INV-999/strings", admin)).hasStatus(404);
  }

  @Test
  void 스캔이_없으면_스트링만_빈_곡선으로() {
    var json = assertThat(get("/api/inverters/INV-058/strings", admin)).bodyJson();
    json.extractingPath("$.scan").isNull();
    json.extractingPath("$.strings.length()").isEqualTo(12);
    json.extractingPath("$.strings[0].no").isEqualTo("S-013");
    json.extractingPath("$.strings[11].no").isEqualTo("S-024");
    json.extractingPath("$.strings[0].points.length()").isEqualTo(0);
  }

  @Test
  void IV_스캔은_3분이_지나면_실패() {
    Long id =
        jdbc.queryForObject(
            """
            insert into control_request (plant_id, device_id, requested_by, item, status, requested_at)
            values ('p-pureundeul', 'INV-061', 'u-admin', 'iv_scan', 'running',
              now() - interval '181 seconds') returning id
            """,
            Long.class);
    timeouts.expire();
    assertThat(status(id)).isEqualTo("failure");
    // 다른 사람의 요청은 볼 수 없다.
    assertThat(get("/api/iv-scans/" + id, login("operator"))).hasStatus(404);
    assertThat(get("/api/iv-scans/" + id, admin)).hasStatusOk();
  }
}
