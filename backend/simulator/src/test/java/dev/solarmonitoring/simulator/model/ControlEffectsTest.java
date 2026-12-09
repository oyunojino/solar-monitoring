package dev.solarmonitoring.simulator.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.simulator.model.ControlEffects.Effect;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class ControlEffectsTest {

  static final Instant T = Instant.parse("2026-06-01T03:00:00Z");

  @Test
  void 효과는_효력_시각부터_적용하고_마지막_것이_이긴다() {
    var e = new ControlEffects();
    e.add("INV-1", new Effect(T, ControlItem.ACTIVE_POWER, new ControlSetting.Percent(60)));
    e.add(
        "INV-1",
        new Effect(T.plusSeconds(600), ControlItem.ACTIVE_POWER, new ControlSetting.Mppt()));
    assertThat(e.outputLimitAt("INV-1", T.minusSeconds(1))).isEqualTo(1);
    assertThat(e.outputLimitAt("INV-1", T)).isEqualTo(0.6);
    assertThat(e.outputLimitAt("INV-1", T.plusSeconds(600))).isEqualTo(1);
    assertThat(e.outputLimitAt("INV-2", T)).isEqualTo(1);
  }

  @Test
  void 정지하면_출력_상한_0_기동하면_다시_제한만() {
    var e = new ControlEffects();
    e.add("INV-1", new Effect(T, ControlItem.ACTIVE_POWER, new ControlSetting.Percent(70)));
    // 순서가 뒤섞여 들어와도 시각순으로 본다.
    e.add("INV-1", new Effect(T.plusSeconds(600), ControlItem.INVERTER_START, null));
    e.add("INV-1", new Effect(T.plusSeconds(300), ControlItem.INVERTER_STOP, null));
    assertThat(e.stoppedAt("INV-1", T.plusSeconds(300))).isTrue();
    assertThat(e.outputLimitAt("INV-1", T.plusSeconds(300))).isZero();
    assertThat(e.stoppedAt("INV-1", T.plusSeconds(600))).isFalse();
    assertThat(e.outputLimitAt("INV-1", T.plusSeconds(600))).isEqualTo(0.7);
  }

  @Test
  void 무효전력은_설정값을_역률_0점9_범위로_자르고_역률은_방향대로() {
    var e = new ControlEffects();
    // 기본: 지상 0.999
    assertThat(e.reactiveAt("INV-1", T, 100))
        .isCloseTo(100 * Math.tan(Math.acos(0.999)), within(1e-9));
    assertThat(e.reactiveAt("INV-1", T, 0)).isZero();
    e.add("INV-1", new Effect(T, ControlItem.REACTIVE_POWER, new ControlSetting.Kvar(-80)));
    assertThat(e.reactiveAt("INV-1", T, 100)).isCloseTo(-48.43, within(0.01));
    assertThat(e.reactiveAt("INV-1", T, 200)).isEqualTo(-80);
    e.add(
        "INV-1",
        new Effect(
            T.plusSeconds(1),
            ControlItem.POWER_FACTOR,
            new ControlSetting.PowerFactor(ControlSetting.Direction.LEADING, 0.95)));
    double q = e.reactiveAt("INV-1", T.plusSeconds(1), 100);
    assertThat(q).isNegative();
    assertThat(100 / Math.hypot(100, q)).isCloseTo(0.95, within(1e-9));
  }
}
