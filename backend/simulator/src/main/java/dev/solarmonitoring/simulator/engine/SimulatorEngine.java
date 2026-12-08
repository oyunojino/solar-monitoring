package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.simulator.config.SimulatorProperties;
import dev.solarmonitoring.simulator.model.PlantModel;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.source.SimulatorSource;
import dev.solarmonitoring.simulator.source.SimulatorSource.InjectionRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.SimPlantRow;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 시뮬레이터 실행. 주기마다 DB 설정을 다시 읽고(읽기 전용), 수신 시각이 된 RTU 보고를 Kafka로 보낸다. 처음 보는 발전소는 과거 데이터부터 채운다. */
@Component
public class SimulatorEngine {

  private static final Logger log = LoggerFactory.getLogger(SimulatorEngine.class);

  private final SimulatorSource source;
  private final SimulatorProperties props;
  private final KafkaTemplate<String, TelemetryReport> kafka;
  private final Clock clock;
  private final Instant startedAt;

  private final Map<String, PlantRuntime> runtimes = new LinkedHashMap<>();
  private Map<String, SimPlantRow> sims = Map.of();
  private Map<String, List<InjectionRow>> injections = Map.of();
  private Instant reloadedAt;

  public SimulatorEngine(
      SimulatorSource source,
      SimulatorProperties props,
      KafkaTemplate<String, TelemetryReport> kafka,
      Clock clock) {
    this.source = source;
    this.props = props;
    this.kafka = kafka;
    this.clock = clock;
    this.startedAt = clock.instant();
  }

  @Scheduled(fixedDelayString = "${simulator.tick:1s}")
  void scheduled() {
    if (!props.enabled()) return;
    try {
      tick();
    } catch (RuntimeException e) {
      // DB 스키마가 아직 없거나(api가 마이그레이션 전) 연결이 끊긴 경우. 다음 주기에 다시 한다.
      log.warn("시뮬레이터 실행 실패: {}", e.getMessage());
      reloadedAt = null;
    }
  }

  /** 한 주기 실행. 보낸 보고 수를 돌려준다. */
  public synchronized int tick() {
    Instant now = clock.instant();
    if (reloadedAt == null || !now.isBefore(reloadedAt.plus(props.reload()))) reload(now);
    int sent = 0;
    for (PlantRuntime rt : runtimes.values()) {
      String id = rt.spec().plantId();
      var reports =
          ReportPlanner.advance(
              rt,
              now,
              sims.get(id),
              injections.getOrDefault(id, List.of()),
              props.maxSlotsPerTick());
      for (TelemetryReport r : reports) {
        kafka
            .send(TelemetryReport.TOPIC, r.plantId(), r)
            .whenComplete((res, e) -> {
              if (e != null)
                log.warn("보고 전송 실패 {} {}: {}", r.plantId(), r.intervalEnd(), e.getMessage());
            });
      }
      sent += reports.size();
    }
    return sent;
  }

  /** DB 설정을 다시 읽는다. 새 발전소는 과거 채우기 시작점과 누적값을 정하고, 없어진 발전소는 뺀다. */
  void reload(Instant now) {
    List<PlantSpec> specs =
        SpecFactory.build(
            props,
            startedAt,
            source.plants(),
            source.inverters(),
            source.irradianceSensors(),
            source.modules());
    Map<String, PlantRuntime> next = new HashMap<>();
    for (PlantSpec spec : specs) {
      PlantRuntime rt = runtimes.get(spec.plantId());
      if (rt != null) {
        rt.update(spec);
      } else {
        Instant lastStored = source.lastStoredInterval(spec.plantId());
        Instant first = Backfill.firstSlotEnd(spec, now, props.backfill(), lastStored);
        var counters =
            Backfill.counters(
                spec,
                first,
                lastStored == null ? Map.of() : source.lastInverterTotals(spec.plantId()),
                lastStored == null ? Map.of() : source.lastModuleTotals(spec.plantId()));
        rt = new PlantRuntime(spec, first, counters);
        log.info("발전소 {} 시작: {}부터", spec.plantId(), first);
      }
      next.put(spec.plantId(), rt);
    }
    runtimes.clear();
    specs.forEach(s -> runtimes.put(s.plantId(), next.get(s.plantId())));

    sims = source.simPlants();
    Instant earliest =
        runtimes.values().stream().map(PlantRuntime::cursor).min(Instant::compareTo).orElse(now);
    injections =
        source.injectionsEndingAfter(earliest.minus(PlantModel.INTERVAL)).stream()
            .collect(Collectors.groupingBy(InjectionRow::plantId));
    reloadedAt = now;
  }

  /** 발전소별 다음 슬롯 구간 끝(상태 확인·테스트용) */
  public synchronized Map<String, Instant> cursors() {
    Map<String, Instant> map = new LinkedHashMap<>();
    runtimes.forEach((id, rt) -> map.put(id, rt.cursor()));
    return map;
  }
}
