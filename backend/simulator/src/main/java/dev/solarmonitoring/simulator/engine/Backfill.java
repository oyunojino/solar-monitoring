package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.simulator.model.PlantModel;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.model.SolarCurve;
import dev.solarmonitoring.simulator.model.Telemetry;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** 과거 데이터 채우기 시작점과 그 시점의 누적 전력량. */
public final class Backfill {

  private Backfill() {}

  /**
   * 첫 슬롯의 구간 끝. "오늘 0시 - 기간", 설치일 0시, 마지막 저장 구간 다음 중 가장 늦은 시점.
   *
   * @param lastStored 마지막 저장 계측의 구간 시작(없으면 null)
   */
  public static Instant firstSlotEnd(
      PlantSpec plant, Instant now, Period period, Instant lastStored) {
    LocalDate today = now.atZone(Kst.ZONE).toLocalDate();
    LocalDate from = today.minus(period);
    if (plant.installedOn().isAfter(from)) from = plant.installedOn();
    Instant start = from.atStartOfDay(Kst.ZONE).toInstant();
    if (lastStored != null) {
      Instant next = lastStored.plus(PlantModel.INTERVAL); // 마지막 저장 구간의 끝 = 다음 구간 시작
      if (next.isAfter(start)) start = next;
    }
    return start.plus(PlantModel.INTERVAL);
  }

  /**
   * 설치일부터 firstSlotEnd 직전 구간까지 모델로 계산한 누적 전력량. 저장된 값이 있으면 그 값을 이어 쓴다.
   *
   * @param storedInverters 저장된 마지막 인버터 누적(kWh), 비어 있으면 계산
   * @param storedModules 저장된 마지막 모듈 누적(Wh), 비어 있으면 계산
   */
  public static Telemetry.Counters counters(
      PlantSpec plant,
      Instant firstSlotEnd,
      Map<String, Double> storedInverters,
      Map<String, Double> storedModules) {
    var computed = new Telemetry.Counters(new HashMap<>(), new HashMap<>());
    boolean needInv =
        plant.inverters().stream().anyMatch(i -> !storedInverters.containsKey(i.deviceId()));
    boolean needMod =
        plant.modules().stream().anyMatch(m -> !storedModules.containsKey(m.moduleId()));
    if (needInv || needMod) {
      Instant until = firstSlotEnd.minus(PlantModel.INTERVAL); // 이 시각에 끝나는 구간까지
      LocalDate last = until.minusNanos(1).atZone(Kst.ZONE).toLocalDate();
      for (LocalDate d = plant.installedOn(); !d.isAfter(last); d = d.plusDays(1)) {
        for (int s = 1; s <= SolarCurve.SLOTS_PER_DAY; s++) {
          if (PlantModel.slotEnd(d, s).isAfter(until)) break;
          if (SolarCurve.sunAtSlot(s) == 0) continue; // 밤에는 0
          var slot = PlantModel.slot(plant, d, s, null, Set.of());
          if (slot != null) Telemetry.accumulate(plant, slot, computed);
        }
      }
    }
    var result = new Telemetry.Counters(new HashMap<>(), new HashMap<>());
    for (var i : plant.inverters()) {
      String id = i.deviceId();
      result
          .inverterKwh()
          .put(id, storedInverters.getOrDefault(id, computed.inverterKwh().getOrDefault(id, 0.0)));
    }
    for (var m : plant.modules()) {
      String id = m.moduleId();
      result
          .moduleWh()
          .put(id, storedModules.getOrDefault(id, computed.moduleWh().getOrDefault(id, 0.0)));
    }
    return result;
  }
}
