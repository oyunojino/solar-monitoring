package dev.solarmonitoring.ingest;

import static dev.solarmonitoring.ingest.Reports.report;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.InverterReading;
import dev.solarmonitoring.ingest.pipeline.AggregateRefresher;
import dev.solarmonitoring.ingest.pipeline.BackfillTracker;
import dev.solarmonitoring.ingest.pipeline.CatchUp;
import dev.solarmonitoring.ingest.pipeline.CommMonitor;
import dev.solarmonitoring.ingest.pipeline.TelemetryProcessor;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** 시드 DB(발전소·설비)로 수집 처리를 확인한다. 테스트마다 다른 발전소와 날짜를 써서 서로 영향을 주지 않게 한다. 통신 판정은 자동 실행을 끄고 직접 부른다. */
@SpringBootTest(
    properties = {
      "spring.flyway.locations=classpath:db/migration,classpath:db/seed",
      "ingest.comm-check=1h",
      "spring.kafka.consumer.group-id=ingest-test",
    })
@AutoConfigureMockMvc
@Import({
  TestcontainersConfig.class,
  IngestApplicationTests.TestClock.class,
  IngestApplicationTests.AlarmSink.class
})
class IngestApplicationTests {

  @Autowired MockMvcTester mvc;
  @Autowired TelemetryProcessor processor;
  @Autowired CommMonitor comm;
  @Autowired CatchUp catchUp;
  @Autowired BackfillTracker backfill;
  @Autowired AggregateRefresher refresher;
  @Autowired JdbcTemplate jdbc;
  @Autowired StringRedisTemplate redis;
  @Autowired MutableClock clock;
  @Autowired KafkaTemplate<String, Object> kafka;
  @Autowired AlarmSink alarmSink;

  static Map<String, Double> kw(Object... pairs) {
    Map<String, Double> map = new LinkedHashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put((String) pairs[i], (Double) pairs[i + 1]);
    return map;
  }

  int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  List<Map<String, Object>> alarms(String plantId, String type) {
    return jdbc.queryForList(
        "select * from alarm where plant_id = ? and type = ? order by occurred_at", plantId, type);
  }

  @Test
  void 헬스체크가_UP이다() {
    assertThat(mvc.get().uri("/actuator/health"))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.status")
        .isEqualTo("UP");
  }

  @Test
  void 보고를_저장하고_중복은_저장하지_않고_로그를_남긴다() {
    Instant end = Instant.parse("2026-05-01T03:00:00Z");
    clock.set(end.plusSeconds(30));
    var r =
        report(
            "p-saebyeok", end, kw("INV-043", 40.0, "INV-044", 41.0), "SEN-013", 600, false, false);

    var first = processor.process(List.of(r, r)); // 같은 묶음 안 중복
    assertThat(first.stored()).isEqualTo(1);
    assertThat(first.duplicates()).isEqualTo(1);
    var again = processor.process(List.of(r)); // 이미 저장된 중복
    assertThat(again.duplicates()).isEqualTo(1);

    assertThat(count("select count(*) from inverter_measurement where plant_id = 'p-saebyeok'"))
        .isEqualTo(2);
    var row =
        jdbc.queryForMap(
            "select time, received_at, active_kw from inverter_measurement where device_id = 'INV-043'");
    assertThat(((java.sql.Timestamp) row.get("time")).toInstant()).isEqualTo(r.intervalStart());
    assertThat(((java.sql.Timestamp) row.get("received_at")).toInstant()).isEqualTo(r.sentAt());
    assertThat(count("select count(*) from sensor_measurement where device_id = 'SEN-013'"))
        .isOne();
    assertThat(
            count(
                "select count(*) from mlpe_measurement where plant_id = 'p-saebyeok' and peak_w = 205"))
        .isOne();
    assertThat(count("select count(*) from weather_observation where plant_id = 'p-saebyeok'"))
        .isOne();

    assertThat(
            jdbc.queryForList(
                "select result || ':' || message from rtu_log where rtu_id = 'rtu-p-saebyeok'"
                    + " and message <> '응답 없음' order by id",
                String.class))
        .containsExactly(
            "success:정상 수신", "duplicate:중복 데이터 수신 · 저장 제외", "duplicate:중복 데이터 수신 · 저장 제외");

    // Redis 최신값과 수신 기록
    assertThat(redis.opsForHash().get("latest:inverter:INV-043", "v").toString())
        .contains("\"activeKw\":40.0");
    assertThat(redis.opsForZSet().size("recv:rtu:rtu-p-saebyeok")).isOne();
  }

  @Test
  void 재시도와_지연_수신을_로그에_남긴다() {
    Instant end = Instant.parse("2026-05-02T03:00:00Z");
    clock.set(end.plusSeconds(900));
    var base = report("p-narae1", end, kw("INV-048", 50.0), "SEN-015", 600, false, false);
    var retried =
        new TelemetryReport(
            base.plantId(),
            base.rtuId(),
            base.intervalStart(),
            base.intervalEnd(),
            base.sentAt(),
            200,
            true,
            false,
            base.inverters(),
            base.sensors(),
            base.mlpe(),
            base.weather());
    var delayed =
        report("p-narae1", end.plusSeconds(300), kw("INV-048", 50.0), null, 0, false, false)
            .withSentAt(end.plusSeconds(600));
    processor.process(List.of(retried, delayed));
    assertThat(
            jdbc.queryForList(
                "select result || ':' || coalesce(response_ms::text, '-') || ':' || message from rtu_log"
                    + " where rtu_id = 'rtu-p-narae1' and message <> '응답 없음' order by time",
                String.class))
        .containsExactly("failure:-:응답 시간초과(재시도)", "success:200:정상 수신", "success:300000:지연 수신");
  }

  @Test
  void 실시간_정전은_계통_이상_알람이_생기고_정상_10분_유지되면_해제된다() throws Exception {
    Instant end = Instant.parse("2026-05-03T03:00:00Z");
    clock.set(end);
    var p = "p-baramgol";
    var inv = kw("INV-026", 0.0, "INV-027", 0.0);
    processor.process(List.of(report(p, end, inv, "SEN-007", 600, true, false)));
    var occurred = alarms(p, "grid_fault");
    assertThat(occurred)
        .singleElement()
        .satisfies(a -> {
          assertThat(a.get("message")).isEqualTo("계통 이상(정전 감지)");
          assertThat(a.get("level")).isEqualTo("critical");
          assertThat(a.get("resolved_at")).isNull();
        });
    // 해제 전에는 다시 만들지 않는다.
    processor.process(List.of(report(p, end.plusSeconds(300), inv, "SEN-007", 600, true, false)));
    assertThat(alarms(p, "grid_fault")).hasSize(1);

    var normal = kw("INV-026", 50.0, "INV-027", 50.0);
    for (int m = 10; m <= 20; m += 5) {
      processor.process(
          List.of(report(p, end.plusSeconds(m * 60L), normal, "SEN-007", 600, false, false)));
    }
    assertThat(alarms(p, "grid_fault").getFirst().get("resolved_at")).isNotNull();
    var resolvedAt =
        ((java.sql.Timestamp) alarms(p, "grid_fault").getFirst().get("resolved_at")).toInstant();
    assertThat(resolvedAt).isEqualTo(end.plusSeconds(20 * 60 + 12));

    assertThat(alarmSink.next(p)).contains("\"event\":\"occurred\"").contains("grid_fault");
    assertThat(alarmSink.next(p)).contains("\"event\":\"resolved\"");
  }

  @Test
  void 과거_채우기_보고는_알람을_만들지_않고_90일_지난_로그는_남기지_않는다() {
    Instant end = Instant.parse("2026-01-10T03:00:00Z");
    clock.set(Instant.parse("2026-06-01T00:00:00Z"));
    backfill.take();
    processor.process(
        List.of(
            report(
                "p-noeul", end, kw("INV-032", 0.0, "INV-033", 0.0), "SEN-009", 600, true, true)));
    assertThat(alarms("p-noeul", "grid_fault")).isEmpty();
    assertThat(count("select count(*) from rtu_log where rtu_id = 'rtu-p-noeul'")).isZero();
    assertThat(count("select count(*) from inverter_measurement where plant_id = 'p-noeul'"))
        .isEqualTo(2);
    assertThat(backfill.take()).isEqualTo(end.minusSeconds(300));
  }

  @Test
  void 과거_구간의_연속_집계를_갱신한다() {
    Instant end = Instant.parse("2025-12-10T03:00:00Z"); // 12시 KST
    clock.set(Instant.parse("2026-06-01T00:00:00Z"));
    processor.process(
        List.of(report("p-haessal2", end, Map.of("INV-011", 60.0), null, 0, false, true)));
    refresher.refresh(end);
    var kwh =
        jdbc.queryForObject(
            "select energy_kwh from inverter_daily where device_id = 'INV-011' and bucket = '2025-12-10'::date::timestamp at time zone 'Asia/Seoul'",
            Double.class);
    assertThat(kwh).isEqualTo(5.0);
  }

  @Test
  void 발전_저하는_다른_인버터_평균의_80퍼센트_미만이_30분_이어지면_생긴다() {
    Instant end = Instant.parse("2026-05-04T03:00:00Z");
    clock.set(end);
    var p = "p-haessal1";
    for (int i = 0; i < 6; i++) {
      var inv = kw("INV-001", 50.0, "INV-002", 50.0, "INV-004", 30.0);
      processor.process(
          List.of(report(p, end.plusSeconds(300L * i), inv, "SEN-001", 700, false, false)));
      if (i < 5) assertThat(alarms(p, "low_generation")).as("%d구간", i + 1).isEmpty();
    }
    assertThat(alarms(p, "low_generation"))
        .singleElement()
        .satisfies(a -> {
          assertThat(a.get("device_id")).isEqualTo("INV-004");
          assertThat(a.get("message")).isEqualTo("INV-04 발전 저하");
          assertThat(a.get("level")).isEqualTo("info");
        });
  }

  @Test
  void 인버터_고장_상태면_인버터_고장_알람() {
    Instant end = Instant.parse("2026-05-05T03:00:00Z");
    clock.set(end);
    var r =
        report(
            "p-haessal1",
            end.plusSeconds(86400),
            kw("INV-005", 0.0, "INV-006", 40.0),
            "SEN-001",
            700,
            false,
            false);
    var faulted =
        r.withInverters(
            r.inverters().stream()
                .map(i ->
                    i.deviceId().equals("INV-005")
                        ? new InverterReading(
                            i.deviceId(),
                            InverterReading.FAULT,
                            0,
                            0,
                            380,
                            380,
                            380,
                            0,
                            0,
                            0,
                            0,
                            0,
                            30,
                            1000,
                            0)
                        : i)
                .toList());
    processor.process(List.of(faulted));
    assertThat(alarms("p-haessal1", "inverter_fault"))
        .singleElement()
        .satisfies(a -> assertThat(a.get("message")).isEqualTo("INV-05 인버터 고장"));
  }

  @Test
  void 수신이_끊기면_통신_두절과_응답_없음_로그() {
    Instant end = Instant.parse("2026-05-06T03:00:00Z");
    clock.set(end);
    var p = "p-deulnyeok";
    // INV-018(들녘 3번)은 두 번째 보고부터 빠진다.
    processor.process(
        List.of(
            report(
                p,
                end,
                kw("INV-016", 50.0, "INV-017", 50.0, "INV-018", 50.0),
                "SEN-005",
                600,
                false,
                false),
            report(
                p,
                end.plusSeconds(300),
                kw("INV-016", 50.0, "INV-017", 50.0),
                "SEN-005",
                600,
                false,
                false),
            report(
                p,
                end.plusSeconds(600),
                kw("INV-016", 50.0, "INV-017", 50.0),
                "SEN-005",
                600,
                false,
                false),
            report(
                p,
                end.plusSeconds(900),
                kw("INV-016", 50.0, "INV-017", 50.0),
                "SEN-005",
                600,
                false,
                false)));
    catchUp.markCaughtUp();

    // 15:00:12 + ... 인버터: 두 번째 최근 수신 없음 → 한 번 받은 시각(end+12초)부터. RTU는 정상
    clock.set(end.plusSeconds(960));
    comm.check();
    assertThat(alarms(p, "comm_loss"))
        .singleElement()
        .satisfies(a -> {
          assertThat(a.get("device_id")).isEqualTo("INV-018");
          assertThat(a.get("message")).isEqualTo("INV-03 통신 두절");
          assertThat(((java.sql.Timestamp) a.get("occurred_at")).toInstant())
              .isEqualTo(end.plusSeconds(12));
        });

    // 보고가 끊기고 30분 뒤: RTU 통신 두절, 응답 없음 로그
    clock.set(end.plusSeconds(900 + 1800));
    comm.check();
    var plantAlarm =
        alarms(p, "comm_loss").stream().filter(a -> a.get("device_id") == null).toList();
    assertThat(plantAlarm)
        .singleElement()
        .satisfies(a -> {
          assertThat(a.get("message")).isEqualTo("RTU 통신 두절");
          // 두 번째로 최근 수신(end+600+12초) + 15분
          assertThat(((java.sql.Timestamp) a.get("occurred_at")).toInstant())
              .isEqualTo(end.plusSeconds(612 + 900));
        });
    // 마지막 구간 끝(end+900) 다음 구간부터 끝 + 1분이 지난 것: end+1200 ... end+2640 → 5건
    assertThat(
            count(
                "select count(*) from rtu_log where rtu_id = 'rtu-p-deulnyeok' and result = 'failure'"))
        .isEqualTo(5);
  }

  @Test
  void Kafka로_받은_보고를_저장한다() throws Exception {
    Instant end = Instant.parse("2026-05-07T03:00:00Z");
    clock.set(end.plusSeconds(30));
    kafka
        .send(
            TelemetryReport.TOPIC,
            "p-gangbyeon",
            report("p-gangbyeon", end, kw("INV-053", 30.0), null, 0, false, false))
        .get(10, TimeUnit.SECONDS);
    for (int i = 0;
        i < 60
            && count("select count(*) from inverter_measurement where device_id = 'INV-053'") == 0;
        i++) {
      Thread.sleep(500);
    }
    assertThat(count("select count(*) from inverter_measurement where device_id = 'INV-053'"))
        .isOne();
  }

  @Test
  void 오늘_이전_날짜의_보고는_일별_통계를_다시_계산하게_기억한다() {
    clock.set(Instant.parse("2026-02-03T00:30:00Z")); // 2/3 09:30 KST
    backfill.takePastDay();
    processor.process(
        List.of(
            report(
                "p-haessal2",
                Instant.parse("2026-02-03T00:00:00Z"),
                Map.of("INV-011", 20.0),
                null,
                0,
                false,
                false)));
    assertThat(backfill.peekPastDay()).as("오늘 보고는 기억하지 않는다").isNull();

    Instant end = Instant.parse("2026-02-02T03:00:00Z"); // 2/2 12:00 KST
    processor.process(
        List.of(report("p-haessal2", end, Map.of("INV-011", 60.0), null, 0, false, true)));
    Instant from = backfill.takePastDay();
    assertThat(from).isEqualTo(end.minusSeconds(300));

    assertThat(refresher.refreshDayStats(from, java.time.LocalDate.of(2026, 2, 3))).isPositive();
    var plant =
        jdbc.queryForMap(
            "select max_kw, max_at from plant_day_stat where plant_id = 'p-haessal2' and day = '2026-02-02'");
    assertThat(plant.get("max_kw")).isEqualTo(60.0);
    assertThat(((java.sql.Timestamp) plant.get("max_at")).toInstant()).isEqualTo(end);
    assertThat(
            count(
                "select count(*) from plant_day_stat where plant_id = 'p-haessal2' and day = '2026-02-03'"))
        .as("오늘은 계산하지 않는다")
        .isZero();
  }

  @Test
  void 밀린_보고를_다_읽으면_통신_판정을_켜고_과거_구간_집계를_갱신한다() throws Exception {
    Instant end = Instant.parse("2026-05-08T03:00:00Z");
    clock.set(end.plusSeconds(30));
    backfill.record(Instant.parse("2026-04-01T00:00:00Z"));
    backfill.recordPastDay(Instant.parse("2026-05-06T15:00:00Z"));
    kafka
        .send(
            TelemetryReport.TOPIC,
            "p-gangbyeon",
            report("p-gangbyeon", end, kw("INV-054", 30.0), null, 0, false, false))
        .get(10, TimeUnit.SECONDS);
    for (int i = 0; i < 60 && (backfill.peek() != null || backfill.peekPastDay() != null); i++)
      Thread.sleep(500);
    assertThat(backfill.peek()).isNull();
    assertThat(backfill.peekPastDay()).isNull();
    assertThat(catchUp.caughtUp()).isTrue();
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class TestClock {
    @Bean
    @Primary
    MutableClock mutableClock() {
      return new MutableClock(Instant.parse("2026-05-01T00:00:00Z"));
    }
  }

  /** alarm-events 메시지를 모아 두는 테스트용 리스너 */
  static class AlarmSink {
    final BlockingQueue<String> received = new LinkedBlockingQueue<>();

    @KafkaListener(
        topics = "alarm-events",
        groupId = "alarm-sink",
        properties = {
          "value.deserializer=org.apache.kafka.common.serialization.StringDeserializer"
        })
    void listen(String message) {
      received.add(message);
    }

    /** 이 발전소의 다음 메시지 */
    String next(String plantId) throws InterruptedException {
      while (true) {
        String m = received.poll(30, TimeUnit.SECONDS);
        if (m == null || m.contains("\"plantId\":\"" + plantId + "\"")) return m;
      }
    }
  }
}
