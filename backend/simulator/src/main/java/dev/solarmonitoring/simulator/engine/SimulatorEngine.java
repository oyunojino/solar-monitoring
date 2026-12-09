package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.simulator.config.SimulatorProperties;
import dev.solarmonitoring.simulator.model.ControlEffects;
import dev.solarmonitoring.simulator.model.PlantModel;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.model.Weather;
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
import tools.jackson.databind.json.JsonMapper;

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
  private final ControlEffects effects = new ControlEffects();
  private boolean effectsLoaded;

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
              props.maxSlotsPerTick(),
              effects);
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

  /** 명령에 어떻게 답할지 */
  public enum Answer {
    /** 정상 처리 */
    OK,
    /** 인버터 장애로 실패 */
    FAIL,
    /** 응답하지 않음(시뮬레이터 정지, 통신 두절·지연). API가 시간초과로 처리한다. */
    SILENT
  }

  /**
   * 지금 인버터에 명령을 보내면 어떻게 답할지. 시뮬레이터 설정과 이상 주입은 DB에서 새로 읽는다.
   *
   * <ul>
   *   <li>모르는 발전소·인버터, 발전소 시뮬레이터 정지, RTU 지연, 그 인버터 지연, 통신 두절: 응답 없음
   *   <li>그 인버터에 장애 주입: 실패
   * </ul>
   */
  public Answer answer(String plantId, String deviceId, Instant now) {
    PlantSpec spec = spec(plantId);
    if (spec == null) return Answer.SILENT;
    var inv =
        spec.inverters().stream()
            .filter(i -> i.deviceId().equals(deviceId))
            .findFirst()
            .orElse(null);
    if (inv == null) return Answer.SILENT;
    if (spec.commLostAt() != null && now.isAfter(spec.commLostAt())) return Answer.SILENT;
    if (inv.commLostAt() != null && now.isAfter(inv.commLostAt())) return Answer.SILENT;
    SimPlantRow sim = source.simPlants().get(plantId);
    if (sim != null && !sim.running() && (sim.since() == null || !now.isBefore(sim.since())))
      return Answer.SILENT;
    var active =
        source.injectionsEndingAfter(now).stream()
            .filter(j -> j.plantId().equals(plantId) && !now.isBefore(j.startedAt()))
            .toList();
    for (InjectionRow j : active) {
      if (!j.type().equals("delay")) continue;
      if (j.targetKind().equals("rtu") || deviceId.equals(j.deviceId())) return Answer.SILENT;
    }
    boolean fault =
        active.stream().anyMatch(j -> j.type().equals("fault") && deviceId.equals(j.deviceId()));
    return fault ? Answer.FAIL : Answer.OK;
  }

  /** 성공한 제어를 이후 구간에 반영한다. */
  public void applyEffect(String deviceId, ControlEffects.Effect effect) {
    effects.add(deviceId, effect);
  }

  public boolean stoppedAt(String deviceId, Instant t) {
    return effects.stoppedAt(deviceId, t);
  }

  private synchronized PlantSpec spec(String plantId) {
    PlantRuntime rt = runtimes.get(plantId);
    return rt == null ? null : rt.spec();
  }

  /** 발전소 인버터 설정. 없으면 null */
  public synchronized PlantSpec.InverterSpec inverter(String plantId, String deviceId) {
    PlantRuntime rt = runtimes.get(plantId);
    return rt == null ? null : inverter(rt, deviceId);
  }

  private static PlantSpec.InverterSpec inverter(PlantRuntime rt, String deviceId) {
    return rt.spec().inverters().stream()
        .filter(i -> i.deviceId().equals(deviceId))
        .findFirst()
        .orElse(null);
  }

  /** 시각 t의 경사면 일사량(W/m²). 고정 날씨를 반영한다. 모르는 발전소면 null */
  public synchronized Double irradianceAt(String plantId, Instant t) {
    PlantRuntime rt = runtimes.get(plantId);
    if (rt == null) return null;
    SimPlantRow sim = sims.get(plantId);
    var ref = PlantModel.slotOf(t);
    var slot =
        PlantModel.slot(
            rt.spec(),
            ref.day(),
            ref.s(),
            sim == null ? null : Weather.fromLabel(sim.weather()),
            java.util.Set.of());
    return slot == null ? null : Math.max(0, slot.irradianceWm2());
  }

  /** 다시 시작했을 때 DB의 성공한 제어로 현재 설정을 되살린다(처음 한 번). */
  private void loadEffects() {
    if (effectsLoaded) return;
    for (var row : source.successfulControls()) {
      var item = Coded.fromCode(ControlItem.class, row.item());
      if (item == null || row.finishedAt() == null) continue;
      ControlSetting setting = null;
      if (row.setting() != null) {
        var flat = JsonMapper.shared().readValue(row.setting(), ControlSetting.Flat.class);
        setting = ControlSetting.of(flat);
      }
      effects.add(row.deviceId(), new ControlEffects.Effect(row.finishedAt(), item, setting));
    }
    effectsLoaded = true;
  }

  /** DB 설정을 다시 읽는다. 새 발전소는 과거 채우기 시작점과 누적값을 정하고, 없어진 발전소는 뺀다. */
  void reload(Instant now) {
    loadEffects();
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
