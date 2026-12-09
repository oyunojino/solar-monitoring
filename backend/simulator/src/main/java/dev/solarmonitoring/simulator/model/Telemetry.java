package dev.solarmonitoring.simulator.model;

import static dev.solarmonitoring.simulator.model.SolarCurve.*;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.InverterReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.ModuleReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.SensorReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.WeatherReading;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 슬롯 출력으로 RTU 보고(계측값)를 만든다. 전압·전류·온도 식은 프론트 가짜 API(mocks/data/plants.ts)와 같다. 누적 전력량은 counters에 더해
 * 간다.
 */
public final class Telemetry {

  /** 주기통신 수신 지연 */
  public static final Duration RECEIVE_DELAY = Duration.ofSeconds(12);

  /** DC 동작 전압(V). DC 전류는 출력 ÷ 이 전압 */
  static final double DC_NOMINAL_V = 650;

  /** 재시도(첫 시도 시간초과)가 생기는 비율 */
  static final double RETRY_RATE = 0.012;

  private Telemetry() {}

  /** 누적값: 인버터 ID → kWh, 모듈 ID → Wh */
  public record Counters(Map<String, Double> inverterKwh, Map<String, Double> moduleWh) {}

  /** 모듈 계측기가 세는 5분 전력량(Wh). 계측기 오차는 모듈·날짜마다 ±1.5% */
  static double moduleMeterWh(PlantSpec.ModuleSpec m, double powerW, int dayIndex) {
    double meterError = 1 + (Rng.mix(m.meterHash(), dayIndex, 5) - 0.5) * 0.03;
    return powerW * INTERVAL_MIN / 60.0 * meterError;
  }

  /** 보고 없이 누적값만 더한다. 설치일부터 과거 채우기 시작점까지의 누적 전력량을 계산할 때 쓴다(가짜 API의 cumulativeEnergy와 같은 방식). */
  public static void accumulate(PlantSpec plant, Slot slot, Counters counters) {
    for (Slot.Output o : slot.outputs()) {
      if (o.kw() == null) continue;
      counters
          .inverterKwh()
          .merge(o.inverter().deviceId(), o.kw() * INTERVAL_MIN / 60.0, Double::sum);
    }
    if (plant.modules().isEmpty()) return;
    double irr = slot.outage() ? 0 : Math.max(0, slot.irradianceWm2());
    int idx = dayIndex(slot.day());
    for (PlantSpec.ModuleSpec m : plant.modules()) {
      counters.moduleWh().merge(m.moduleId(), moduleMeterWh(m, m.factor() * irr, idx), Double::sum);
    }
  }

  /** 슬롯을 보고로. 받은 인버터가 없으면(RTU 응답 없음) null */
  public static TelemetryReport report(
      PlantSpec plant, Slot slot, Counters counters, boolean backfill) {
    return report(plant, slot, counters, backfill, ControlEffects.none());
  }

  /** 제어 효과(무효전력·역률)를 반영한 보고 */
  public static TelemetryReport report(
      PlantSpec plant, Slot slot, Counters counters, boolean backfill, ControlEffects effects) {
    if (!slot.received()) return null;
    int minute =
        slot.intervalEnd().atZone(Kst.ZONE).getHour() * 60
            + slot.intervalEnd().atZone(Kst.ZONE).getMinute();
    boolean line = plant.voltageType() == VoltageType.LINE;
    double nominalV = line ? 380 : 220;
    double phases = line ? Math.sqrt(3) : 3;
    double minutes = INTERVAL_MIN;

    List<InverterReading> inverters = new ArrayList<>();
    for (Slot.Output o : slot.outputs()) {
      if (o.kw() == null) continue;
      var inv = o.inverter();
      double kw = o.kw();
      String id = inv.modelId();
      double v = slot.outage() ? 0.4 : nominalV * wiggle(Rng.hashOf(id + "v"), minute, 0.006);
      double ac = kw > 0 ? kw * 1000 / (phases * v * 0.99) : 0;
      double energy = kw * minutes / 60;
      double total = counters.inverterKwh().merge(inv.deviceId(), energy, Double::sum);
      inverters.add(
          new InverterReading(
              inv.deviceId(),
              o.fault() ? InverterReading.FAULT : InverterReading.NORMAL,
              kw,
              effects.reactiveAt(inv.deviceId(), slot.intervalEnd(), kw),
              v,
              v * 1.003,
              v * 0.997,
              ac,
              ac * 1.01,
              ac * 0.99,
              kw > 0 ? DC_NOMINAL_V * wiggle(Rng.hashOf(id + "dc"), minute, 0.02) : 0,
              kw > 0 ? kw * 1000 / DC_NOMINAL_V : 0,
              4
                  + 28 * slot.sun() * inv.derate()
                  + (Rng.hashOf(id) % 30) / 10.0
                  + 0.6 * wiggle(Rng.hashOf(id + "t"), minute, 1),
              total,
              energy));
    }

    double irr = slot.outage() ? 0 : Math.max(0, slot.irradianceWm2());
    List<SensorReading> sensors =
        plant.irradianceSensorIds().stream()
            .map(id -> new SensorReading(id, slot.irradianceWm2()))
            .toList();

    List<ModuleReading> modules = new ArrayList<>();
    int idx = dayIndex(slot.day());
    int peakSlot = (int) (slot.intervalEnd().toEpochMilli() / 300_000 % 100_000);
    for (PlantSpec.ModuleSpec m : plant.modules()) {
      double w = m.factor() * irr;
      double total = counters.moduleWh().merge(m.moduleId(), moduleMeterWh(m, w, idx), Double::sum);
      // 순간 최대출력: 5분 계측값보다 조금 높다
      double peak = w * (1 + 0.03 * Rng.mix(m.peakHash(), peakSlot, 9));
      modules.add(new ModuleReading(m.moduleId(), w, peak, total));
    }

    double hour = minute / 60.0;
    double temperature =
        Math.round((2 + 8 * sunFactor(hour) + (38 - plant.latitude())) * 10) / 10.0;
    var weather =
        new WeatherReading(
            slot.weather().label(), temperature, slot.weather().precipitationProbability());

    boolean retried = Rng.mix(plant.hash(), idx, slot.s() + 7919) < RETRY_RATE;
    Instant sentAt = slot.intervalEnd().plus(RECEIVE_DELAY);
    int responseMs = (int) Math.round(120 + 180 * Rng.mix(plant.hash(), idx, slot.s()));
    return new TelemetryReport(
        plant.plantId(),
        plant.rtuId(),
        slot.intervalStart(),
        slot.intervalEnd(),
        sentAt,
        responseMs,
        retried,
        backfill,
        inverters,
        sensors,
        modules,
        weather);
  }
}
