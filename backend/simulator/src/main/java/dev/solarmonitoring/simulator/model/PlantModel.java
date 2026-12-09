package dev.solarmonitoring.simulator.model;

import static dev.solarmonitoring.simulator.model.SolarCurve.*;

import dev.solarmonitoring.domain.Kst;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * 가상 발전 모델. 인버터 5분 출력을 일사 곡선, 계절, 날짜별 날씨로 만든다. 같은 발전소·인버터·시각이면 항상 같은 값이다. 프론트 가짜
 * API(mocks/data/sim.ts의 daySlots)와 같은 식이다.
 */
public final class PlantModel {

  public static final Duration INTERVAL = Duration.ofMinutes(INTERVAL_MIN);

  private PlantModel() {}

  /** 시각 t가 들어 있는 슬롯(그날, 1~288). 구간 끝 시각은 그 슬롯에 넣는다. */
  public record SlotRef(LocalDate day, int s) {}

  public static SlotRef slotOf(Instant t) {
    LocalDate day = t.minusNanos(1).atZone(Kst.ZONE).toLocalDate();
    long sec = Duration.between(day.atStartOfDay(Kst.ZONE).toInstant(), t).getSeconds();
    long step = INTERVAL.getSeconds();
    return new SlotRef(day, (int) Math.max(1, (sec + step - 1) / step));
  }

  /** 슬롯 s(1~288)의 구간 끝 시각 */
  public static Instant slotEnd(LocalDate day, int s) {
    return day.atStartOfDay(Kst.ZONE).toInstant().plus(INTERVAL.multipliedBy(s));
  }

  /**
   * 슬롯 하나를 만든다. 설치일 전이면 null.
   *
   * @param fixedWeather 시뮬레이터에서 고정한 날씨(자동이면 null)
   * @param faultDevices 장애를 주입한 인버터 ID
   */
  public static Slot slot(
      PlantSpec plant, LocalDate day, int s, Weather fixedWeather, Set<String> faultDevices) {
    return slot(plant, day, s, fixedWeather, faultDevices, ControlEffects.none());
  }

  /**
   * 제어 효과를 반영한 슬롯. 유효전력 제한은 출력 상한이고 정지 중이면 출력 0이다(구간 끝 시각 기준).
   *
   * @param effects 성공한 제어
   */
  public static Slot slot(
      PlantSpec plant,
      LocalDate day,
      int s,
      Weather fixedWeather,
      Set<String> faultDevices,
      ControlEffects effects) {
    if (day.isBefore(plant.installedOn())) return null;
    Instant end = slotEnd(day, s);
    Instant start = end.minus(INTERVAL);
    double season = season(day);
    double dayFactor = dayWeatherFactor(plant.hash(), day);
    double f = fixedWeather != null ? season * fixedWeather.fixedFactor() : season * dayFactor;
    Weather weather = fixedWeather != null ? fixedWeather : weatherKind(dayFactor);
    double sun = sunAtSlot(s);
    int idx = dayIndex(day);
    boolean outage = plant.outageAt() != null && end.isAfter(plant.outageAt());
    // 수신 시각(구간 끝 + 12초) 기준으로 통신 두절을 본다.
    Instant receivedAt = end.plus(Telemetry.RECEIVE_DELAY);
    boolean plantLost = plant.commLostAt() != null && receivedAt.isAfter(plant.commLostAt());

    List<Slot.Output> outputs = new ArrayList<>();
    for (PlantSpec.InverterSpec inv : plant.inverters()) {
      if (plantLost || (inv.commLostAt() != null && receivedAt.isAfter(inv.commLostAt()))) {
        outputs.add(new Slot.Output(inv, null, false));
        continue;
      }
      boolean fault = faultDevices.contains(inv.deviceId());
      double kw;
      if (outage || sun == 0 || fault) kw = 0;
      else if (Rng.mix(inv.hash(), idx, s) < inv.tripRate()) kw = 0;
      else
        kw =
            inv.ratedKw()
                * plant.performance()
                * inv.derate()
                * f
                * sun
                * wiggleAtSlot(inv.hash(), s, 0.04);
      // 유효전력 제한(제어)은 출력 상한이다.
      kw = Math.min(kw, inv.ratedKw() * effects.outputLimitAt(inv.deviceId(), end));
      outputs.add(new Slot.Output(inv, kw, fault));
    }
    int irrHash = Rng.hashOf(plant.plantId() + "irr");
    double irradiance = 1000 * 0.85 * f * sun * wiggleAtSlot(irrHash, s, 0.04);
    return new Slot(day, s, start, end, sun, f, weather, irradiance, outage, outputs);
  }
}
