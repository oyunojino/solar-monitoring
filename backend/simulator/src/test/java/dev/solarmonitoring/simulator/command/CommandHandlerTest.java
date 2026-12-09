package dev.solarmonitoring.simulator.command;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.solarmonitoring.domain.control.ControlCommand;
import dev.solarmonitoring.domain.control.ControlReply;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.domain.plant.GridType;
import dev.solarmonitoring.simulator.config.SimulatorProperties;
import dev.solarmonitoring.simulator.engine.SimulatorEngine;
import dev.solarmonitoring.simulator.source.SimulatorSource;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import tools.jackson.databind.json.JsonMapper;

/** 발전소 하나(인버터 2대)를 DB 대신 고정 값으로 읽는다. 시계는 2026-06-01 12:00:12(KST) */
class CommandHandlerTest {

  static final Instant NOW = Instant.parse("2026-06-01T03:00:12Z");

  /** 고정 값 원본. 시뮬레이터 설정과 주입은 테스트에서 바꾼다. */
  static class StubSource extends SimulatorSource {
    final Map<String, SimPlantRow> sims = new HashMap<>();
    final List<InjectionRow> injections = new ArrayList<>();
    final List<ControlRow> controls = new ArrayList<>();

    StubSource() {
      super(null);
    }

    @Override
    public List<PlantRow> plants() {
      return List.of(new PlantRow("p-x", "rtu-p-x", LocalDate.of(2024, 1, 1), 35.0, GridType.HIGH));
    }

    @Override
    public List<InverterRow> inverters() {
      return List.of(
          new InverterRow("p-x", "INV-1", 1, 100), new InverterRow("p-x", "INV-2", 2, 100));
    }

    @Override
    public List<SensorRow> irradianceSensors() {
      return List.of(new SensorRow("p-x", "SEN-1"));
    }

    @Override
    public List<ModuleRow> modules() {
      return List.of();
    }

    @Override
    public Map<String, SimPlantRow> simPlants() {
      return Map.copyOf(sims);
    }

    @Override
    public List<InjectionRow> injectionsEndingAfter(Instant after) {
      return injections.stream().filter(j -> j.endsAt().isAfter(after)).toList();
    }

    @Override
    public List<ControlRow> successfulControls() {
      return controls;
    }

    @Override
    public Instant lastStoredInterval(String plantId) {
      return NOW.minus(Duration.ofMinutes(30));
    }

    @Override
    public Map<String, Double> lastInverterTotals(String plantId) {
      return Map.of();
    }

    @Override
    public Map<String, Double> lastModuleTotals(String plantId) {
      return Map.of();
    }
  }

  StubSource source;
  SimulatorEngine engine;
  CommandHandler handler;
  ThreadPoolTaskScheduler scheduler;
  final List<ControlReply> replies = new CopyOnWriteArrayList<>();

  @BeforeEach
  @SuppressWarnings({"unchecked", "rawtypes"})
  void setUp() {
    source = new StubSource();
    source.controls.add(
        new SimulatorSource.ControlRow("INV-2", "inverter_stop", null, NOW.minusSeconds(3600)));
    KafkaTemplate kafka = mock(KafkaTemplate.class);
    when(kafka.send(anyString(), anyString(), any()))
        .thenAnswer(inv -> {
          if (inv.getArgument(2) instanceof ControlReply r) replies.add(r);
          return CompletableFuture.completedFuture(null);
        });
    var props =
        new SimulatorProperties(
            true,
            Period.ofDays(1),
            null,
            0,
            null,
            0,
            false,
            Map.of(),
            new SimulatorProperties.Control(
                Duration.ofMillis(10),
                Duration.ofMillis(20),
                Duration.ofMillis(10),
                Duration.ofMillis(50)));
    Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    engine = new SimulatorEngine(source, props, kafka, clock);
    engine.tick();
    scheduler = new ThreadPoolTaskScheduler();
    scheduler.initialize();
    handler = new CommandHandler(engine, props, kafka, scheduler, JsonMapper.shared(), clock);
  }

  @AfterEach
  void tearDown() {
    scheduler.shutdown();
  }

  static ControlCommand cmd(long id, String device, String item, ControlSetting setting) {
    return new ControlCommand(
        id, "p-x", device, item, setting == null ? null : setting.flat(), NOW.minusSeconds(1));
  }

  List<String> statuses(long id, int count) throws InterruptedException {
    long until = System.nanoTime() + Duration.ofSeconds(5).toNanos();
    while (replies.stream().filter(r -> r.controlId() == id).count() < count
        && System.nanoTime() < until) Thread.sleep(10);
    return replies.stream().filter(r -> r.controlId() == id).map(ControlReply::status).toList();
  }

  @Test
  void 평소에는_성공하고_설정을_반영한다() throws Exception {
    handler.handle(cmd(1, "INV-1", "inverter_stop", null));
    assertThat(statuses(1, 1)).containsExactly("success");
    assertThat(replies.getFirst().at()).isEqualTo(NOW);
    assertThat(engine.stoppedAt("INV-1", NOW)).isTrue();
  }

  @Test
  void 다시_시작하면_DB의_성공한_제어를_되살린다() {
    assertThat(engine.stoppedAt("INV-2", NOW)).isTrue();
    assertThat(engine.stoppedAt("INV-1", NOW)).isFalse();
  }

  @Test
  void 장애를_주입한_인버터는_실패() throws Exception {
    source.injections.add(
        new SimulatorSource.InjectionRow(
            1, "p-x", "inverter", "INV-1", "fault", NOW.minusSeconds(60), NOW.plusSeconds(600)));
    handler.handle(cmd(2, "INV-1", "active_power", new ControlSetting.Percent(50)));
    assertThat(statuses(2, 1)).containsExactly("failure");
  }

  @Test
  void 시뮬레이터_정지_RTU_지연_오래된_명령에는_답하지_않는다() throws Exception {
    source.injections.add(
        new SimulatorSource.InjectionRow(
            1, "p-x", "rtu", null, "delay", NOW.minusSeconds(60), NOW.plusSeconds(600)));
    handler.handle(cmd(3, "INV-1", "active_power", new ControlSetting.Mppt()));
    source.injections.clear();
    source.sims.put(
        "p-x", new SimulatorSource.SimPlantRow("p-x", false, NOW.minusSeconds(5), "auto"));
    handler.handle(cmd(4, "INV-1", "active_power", new ControlSetting.Mppt()));
    source.sims.clear();
    handler.handle(
        new ControlCommand(5, "p-x", "INV-1", "inverter_stop", null, NOW.minusSeconds(31)));
    handler.handle(cmd(6, "INV-9", "inverter_stop", null));
    Thread.sleep(300);
    assertThat(replies).isEmpty();
  }

  @Test
  void IV_스캔은_진행을_알리고_곡선과_함께_완료() throws Exception {
    handler.handle(cmd(7, "INV-1", "iv_scan", null));
    assertThat(statuses(7, 2)).containsExactly("running", "completed");
    var done = replies.get(1).scan();
    assertThat(done.irradianceWm2()).isPositive();
    assertThat(done.strings()).hasSize(12);
    assertThat(done.strings().getFirst().points()).hasSize(21);
    // 정지한 인버터는 실패
    handler.handle(cmd(8, "INV-2", "iv_scan", null));
    assertThat(statuses(8, 2)).containsExactly("running", "failure");
  }
}
