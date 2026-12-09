package dev.solarmonitoring.simulator.model;

import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.control.ControlSetting;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 성공한 제어를 가상 발전에 반영한다. 가짜 API(mocks/data/controlEffects.ts)와 같은 방식이다.
 *
 * <ul>
 *   <li>유효전력 제한은 출력 상한(정격의 %), MPPT는 제한 해제
 *   <li>무효전력 설정은 무효전력을 정하고(현재 유효전력의 역률 0.90 범위로 자름), 역률 설정은 역률을 정한다. 없으면 기본 역률(지상 0.999)
 *   <li>정지 명령 뒤에는 출력 0, 기동 명령 뒤에는 다시 발전
 *   <li>설정은 효력 시각(결과 시각) 이후의 구간에 적용한다. 구간은 구간 끝 시각으로 본다.
 * </ul>
 */
public final class ControlEffects {

  /** 기본 운전 역률(지상) */
  public static final double DEFAULT_POWER_FACTOR = 0.999;

  public record Effect(Instant at, ControlItem item, ControlSetting setting) {}

  private static final Set<ControlItem> START_STOP =
      Set.of(ControlItem.INVERTER_START, ControlItem.INVERTER_STOP);
  private static final Set<ControlItem> ACTIVE = Set.of(ControlItem.ACTIVE_POWER);
  private static final Set<ControlItem> REACTIVE =
      Set.of(ControlItem.REACTIVE_POWER, ControlItem.POWER_FACTOR);

  private final Map<String, List<Effect>> byDevice = new ConcurrentHashMap<>();

  /** 효과를 더한다. 같은 인버터 안에서 시각순을 지킨다. */
  public void add(String deviceId, Effect effect) {
    byDevice.compute(
        deviceId,
        (k, old) -> {
          List<Effect> list = old == null ? new ArrayList<>() : new ArrayList<>(old);
          list.add(effect);
          list.sort(Comparator.comparing(Effect::at));
          return List.copyOf(list);
        });
  }

  private Effect lastAt(String deviceId, Instant t, Set<ControlItem> items) {
    Effect found = null;
    for (Effect e : byDevice.getOrDefault(deviceId, List.of())) {
      if (e.at().isAfter(t)) break;
      if (items.contains(e.item())) found = e;
    }
    return found;
  }

  /** 정지 명령으로 멈춘 상태 */
  public boolean stoppedAt(String deviceId, Instant t) {
    Effect e = lastAt(deviceId, t, START_STOP);
    return e != null && e.item() == ControlItem.INVERTER_STOP;
  }

  /** 출력 상한(정격 대비 0~1). 정지면 0, 제한이 없거나 MPPT면 1 */
  public double outputLimitAt(String deviceId, Instant t) {
    if (stoppedAt(deviceId, t)) return 0;
    Effect e = lastAt(deviceId, t, ACTIVE);
    return e != null && e.setting() instanceof ControlSetting.Percent p ? p.value() / 100 : 1;
  }

  /** 유효전력 p(kW)일 때 무효전력(kvar, +지상). 출력이 없으면 0 */
  public double reactiveAt(String deviceId, Instant t, double p) {
    if (!(p > 0)) return 0;
    Effect e = lastAt(deviceId, t, REACTIVE);
    if (e != null && e.setting() instanceof ControlSetting.Kvar k) {
      double limit = p * ControlRules.REACTIVE_RATIO;
      return Math.max(-limit, Math.min(limit, k.value()));
    }
    double pf = DEFAULT_POWER_FACTOR;
    double sign = 1;
    if (e != null && e.setting() instanceof ControlSetting.PowerFactor f) {
      pf = f.value();
      if (f.mode() == ControlSetting.Direction.LEADING) sign = -1;
    }
    return sign * p * Math.tan(Math.acos(pf));
  }

  /** 효과가 하나도 없는 빈 값 */
  public static ControlEffects none() {
    return new ControlEffects();
  }
}
