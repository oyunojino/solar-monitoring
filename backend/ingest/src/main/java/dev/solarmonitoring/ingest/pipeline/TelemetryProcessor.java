package dev.solarmonitoring.ingest.pipeline;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.alarm.DetectionRules;
import dev.solarmonitoring.domain.monitoring.GridStatus;
import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import dev.solarmonitoring.domain.monitoring.PhaseValues;
import dev.solarmonitoring.domain.telemetry.ReceiveRules;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.InverterReading;
import dev.solarmonitoring.ingest.alarm.AlarmService;
import dev.solarmonitoring.ingest.live.LiveStore;
import dev.solarmonitoring.ingest.live.LiveStore.Latest;
import dev.solarmonitoring.ingest.live.LiveStore.Received;
import dev.solarmonitoring.ingest.reference.ReferenceCache;
import dev.solarmonitoring.ingest.store.MeasurementStore;
import dev.solarmonitoring.ingest.store.MeasurementStore.InverterRow;
import dev.solarmonitoring.ingest.store.MeasurementStore.ModuleRow;
import dev.solarmonitoring.ingest.store.MeasurementStore.SensorRow;
import dev.solarmonitoring.ingest.store.MeasurementStore.WeatherRow;
import dev.solarmonitoring.ingest.store.RtuLogStore;
import dev.solarmonitoring.ingest.store.RtuLogStore.LogRow;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * RTU 보고 묶음 처리: 중복 확인 → 저장 → RTU 로그 → Redis 최신값·수신 기록 → (실시간 보고만) 알람 판정.
 *
 * <p>같은 설비·구간이 이미 저장돼 있거나 같은 묶음에 먼저 나온 보고는 중복으로 보고 저장하지 않는다.
 */
@Component
public class TelemetryProcessor {

  private final MeasurementStore measurements;
  private final RtuLogStore logs;
  private final LiveStore live;
  private final AlarmService alarms;
  private final ReferenceCache refs;
  private final BackfillTracker backfill;
  private final JsonMapper json;
  private final Clock clock;

  public TelemetryProcessor(
      MeasurementStore measurements,
      RtuLogStore logs,
      LiveStore live,
      AlarmService alarms,
      ReferenceCache refs,
      BackfillTracker backfill,
      JsonMapper json,
      Clock clock) {
    this.measurements = measurements;
    this.logs = logs;
    this.live = live;
    this.alarms = alarms;
    this.refs = refs;
    this.backfill = backfill;
    this.json = json;
    this.clock = clock;
  }

  /** 처리 결과(테스트·로그용) */
  public record Result(int stored, int duplicates) {}

  /** 최신값 JSON */
  record LatestValue(Instant time, Instant receivedAt, Object value) {}

  public Result process(List<TelemetryReport> reports) {
    Instant now = clock.instant();

    // 1. 묶음 안 중복: 인버터 계측이 모두 앞 보고와 겹치면 중복
    Set<String> seen = new HashSet<>();
    List<TelemetryReport> candidates = new ArrayList<>();
    List<TelemetryReport> duplicates = new ArrayList<>();
    for (TelemetryReport r : reports) {
      List<String> keys = keys(r);
      if (!keys.isEmpty() && seen.containsAll(keys)) duplicates.add(r);
      else candidates.add(r);
      seen.addAll(keys);
    }

    // 2. 인버터 저장. 하나도 들어가지 않은 보고는 이미 저장된 중복
    List<InverterRow> rows = new ArrayList<>();
    for (TelemetryReport r : candidates) rows.addAll(inverterRows(r));
    Set<String> inserted = measurements.insertInverters(rows);
    List<TelemetryReport> stored = new ArrayList<>();
    for (TelemetryReport r : candidates) {
      List<String> keys = keys(r);
      if (keys.isEmpty() || keys.stream().anyMatch(inserted::contains)) stored.add(r);
      else duplicates.add(r);
    }

    // 3. 나머지 계측 저장
    List<SensorRow> sensors = new ArrayList<>();
    List<ModuleRow> modules = new ArrayList<>();
    List<WeatherRow> weather = new ArrayList<>();
    for (TelemetryReport r : stored) {
      for (var s : r.sensors()) {
        sensors.add(
            new SensorRow(
                r.intervalStart(), s.deviceId(), r.plantId(), s.irradianceWm2(), r.sentAt()));
      }
      for (var m : r.mlpe()) {
        modules.add(
            new ModuleRow(
                r.intervalStart(),
                r.plantId(),
                m.moduleId(),
                m.powerW(),
                m.peakW(),
                m.totalEnergyWh(),
                r.sentAt()));
      }
      if (r.weather() != null) {
        var w = r.weather();
        weather.add(
            new WeatherRow(
                r.intervalStart(),
                r.plantId(),
                w.condition(),
                w.temperatureC(),
                w.precipitationProbability()));
      }
    }
    measurements.insertSensors(sensors);
    measurements.insertModules(modules);
    measurements.insertWeather(weather);

    // 4. RTU 로그(보관 기간 안만)
    List<LogRow> logRows = new ArrayList<>();
    for (TelemetryReport r : stored) {
      if (!ReceiveRules.withinRetention(r.sentAt(), now)) continue;
      if (r.retried()) {
        logRows.add(
            new LogRow(
                r.sentAt().minus(ReceiveRules.RETRY_GAP),
                r.rtuId(),
                "failure",
                null,
                ReceiveRules.MSG_RETRY));
      }
      boolean delayed = ReceiveRules.isDelayed(r.intervalEnd(), r.sentAt());
      logRows.add(
          new LogRow(
              r.sentAt(),
              r.rtuId(),
              "success",
              ReceiveRules.responseMs(r.intervalEnd(), r.sentAt(), r.responseMs()),
              delayed ? ReceiveRules.MSG_DELAYED : ReceiveRules.MSG_OK));
    }
    for (TelemetryReport r : duplicates) {
      if (!ReceiveRules.withinRetention(r.sentAt(), now)) continue;
      logRows.add(
          new LogRow(
              r.sentAt(), r.rtuId(), "duplicate", r.responseMs(), ReceiveRules.MSG_DUPLICATE));
    }
    logs.insert(logRows);

    // 5. Redis: 묶음 안에서 키마다 가장 최근 값만 보낸다.
    Map<String, LatestValue> latest = new HashMap<>();
    List<Received> received = new ArrayList<>();
    Map<String, Instant> lastSlots = new HashMap<>();
    for (TelemetryReport r : stored) {
      Instant t = r.intervalStart();
      for (var inv : r.inverters()) {
        putLatest(latest, LiveStore.latestKey("inverter", inv.deviceId()), t, r.sentAt(), inv);
        received.add(new Received(LiveStore.deviceReceivedKey(inv.deviceId()), t, r.sentAt()));
      }
      for (var s : r.sensors()) {
        putLatest(latest, LiveStore.latestKey("sensor", s.deviceId()), t, r.sentAt(), s);
        received.add(new Received(LiveStore.deviceReceivedKey(s.deviceId()), t, r.sentAt()));
      }
      if (!r.mlpe().isEmpty()) {
        putLatest(latest, LiveStore.latestKey("mlpe", r.plantId()), t, r.sentAt(), r.mlpe());
      }
      if (r.weather() != null) {
        putLatest(latest, LiveStore.latestKey("weather", r.plantId()), t, r.sentAt(), r.weather());
      }
      received.add(new Received(LiveStore.rtuReceivedKey(r.rtuId()), t, r.sentAt()));
      lastSlots.merge(r.rtuId(), r.intervalEnd(), (a, b) -> a.isAfter(b) ? a : b);
    }
    live.write(
        latest.entrySet().stream()
            .map(e ->
                new Latest(e.getKey(), e.getValue().time(), json.writeValueAsString(e.getValue())))
            .toList(),
        trimReceived(received),
        lastSlots);

    // 6. 과거 채우기는 집계 갱신 대상으로 기억하고, 실시간 보고만 알람을 판정한다.
    stored.stream()
        .filter(TelemetryReport::backfill)
        .map(TelemetryReport::intervalStart)
        .min(Instant::compareTo)
        .ifPresent(backfill::record);
    // 오늘 이전 날짜의 보고는 그 날짜의 일별 통계를 다시 계산하게 기억한다.
    Instant todayStart = now.atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
    stored.stream()
        .map(TelemetryReport::intervalStart)
        .filter(t -> t.isBefore(todayStart))
        .min(Instant::compareTo)
        .ifPresent(backfill::recordPastDay);
    for (TelemetryReport r : stored) if (!r.backfill()) judge(r);
    return new Result(stored.size(), duplicates.size());
  }

  private static List<String> keys(TelemetryReport r) {
    return r.inverters().stream()
        .map(i -> MeasurementStore.key(i.deviceId(), r.intervalStart()))
        .toList();
  }

  /** 묶음 안에서 키마다 가장 최근 구간 값만 남긴다. */
  private static void putLatest(
      Map<String, LatestValue> map, String key, Instant time, Instant receivedAt, Object value) {
    LatestValue prev = map.get(key);
    if (prev != null && !time.isAfter(prev.time())) return;
    map.put(key, new LatestValue(time, receivedAt, value));
  }

  private static List<InverterRow> inverterRows(TelemetryReport r) {
    List<InverterRow> rows = new ArrayList<>();
    for (InverterReading i : r.inverters()) {
      rows.add(
          new InverterRow(
              r.intervalStart(),
              i.deviceId(),
              r.plantId(),
              i.activeKw(),
              i.reactiveKvar(),
              i.voltageR(),
              i.voltageS(),
              i.voltageT(),
              i.currentR(),
              i.currentS(),
              i.currentT(),
              i.dcVoltageV(),
              i.dcCurrentA(),
              i.temperatureC(),
              i.totalEnergyKwh(),
              i.energyKwh(),
              r.sentAt()));
    }
    return rows;
  }

  /** 키마다 최근 5건만 보낸다(과거 채우기 묶음은 수백 건이라). */
  private static List<Received> trimReceived(List<Received> all) {
    Map<String, List<Received>> byKey = new HashMap<>();
    for (Received r : all) byKey.computeIfAbsent(r.key(), k -> new ArrayList<>()).add(r);
    List<Received> out = new ArrayList<>();
    for (var list : byKey.values()) {
      list.sort((a, b) -> b.receivedAt().compareTo(a.receivedAt()));
      out.addAll(list.subList(0, Math.min(5, list.size())));
    }
    return out;
  }

  /** 계통 이상, 인버터 고장, 발전 저하 판정 (통신 두절은 CommMonitor) */
  private void judge(TelemetryReport r) {
    var plant = refs.plant(r.plantId());
    if (plant == null) return;
    Instant at = r.sentAt();

    if (!r.inverters().isEmpty()) {
      double avg =
          MonitoringRules.averageVoltage(
              r.inverters().stream()
                  .map(i -> new PhaseValues(i.voltageR(), i.voltageS(), i.voltageT()))
                  .toList());
      GridStatus grid = MonitoringRules.gridStatus(avg, plant.voltageType());
      alarms.observe(
          r.plantId(),
          null,
          AlarmType.GRID_FAULT,
          grid != GridStatus.NORMAL,
          at,
          DetectionRules.gridDetail(grid));
    }

    Double irradiance =
        r.sensors().isEmpty()
            ? null
            : r.sensors().stream().mapToDouble(s -> s.irradianceWm2()).average().orElse(0);
    List<DetectionRules.Output> outputs = new ArrayList<>();
    for (InverterReading i : r.inverters()) {
      var ref = refs.inverter(i.deviceId());
      if (ref != null && i.state().equals(InverterReading.NORMAL)) {
        outputs.add(new DetectionRules.Output(i.deviceId(), i.activeKw(), ref.ratedKw()));
      }
    }
    for (InverterReading i : r.inverters()) {
      boolean fault = i.state().equals(InverterReading.FAULT);
      alarms.observe(r.plantId(), i.deviceId(), AlarmType.INVERTER_FAULT, fault, at, null);
      if (fault) continue;
      var target = outputs.stream().filter(o -> o.deviceId().equals(i.deviceId())).findFirst();
      if (target.isEmpty()) continue;
      Boolean low = DetectionRules.isLowGeneration(target.get(), outputs, irradiance);
      if (low == null) continue;
      int count = DetectionRules.nextLowCount(live.lowCount(i.deviceId()), low);
      live.setLowCount(i.deviceId(), count);
      alarms.observe(
          r.plantId(),
          i.deviceId(),
          AlarmType.LOW_GENERATION,
          DetectionRules.lowGenerationAbnormal(count),
          at,
          null);
    }
  }
}
