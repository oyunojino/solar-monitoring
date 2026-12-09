package dev.solarmonitoring.domain.control;

import static dev.solarmonitoring.domain.control.ControlRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.control.ControlSetting.Direction;
import dev.solarmonitoring.domain.control.ControlSetting.Kvar;
import dev.solarmonitoring.domain.control.ControlSetting.Mppt;
import dev.solarmonitoring.domain.control.ControlSetting.Percent;
import dev.solarmonitoring.domain.control.ControlSetting.PowerFactor;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * 프론트 domain/control/rules.test.ts와 같은 사례. 서버는 입력 글자 대신 JSON 숫자를 받으므로 글자 형식 사례("", "abc")는 숫자로 나타낼
 * 수 없어 뺐다.
 */
class ControlRulesTest {

  @Test
  void 무효전력_한계는_현재_유효전력_곱하기_tan_acos_0점9_소수_첫째_자리_내림() {
    assertThat(reactiveLimitKvar(76.8)).isEqualTo(37.1);
    assertThat(reactiveLimitKvar(100.0)).isEqualTo(48.4);
    assertThat(reactiveLimitKvar(0.0)).isZero();
    assertThat(reactiveLimitKvar(null)).isZero();
  }

  @Test
  void 유효전력_MPPT_또는_0에서_100_정수_퍼센트() {
    assertThat(validate(ControlItem.ACTIVE_POWER, new Mppt(), 50.0).setting())
        .isEqualTo(new Mppt());
    assertThat(validate(ControlItem.ACTIVE_POWER, new Percent(80), 50.0).setting())
        .isEqualTo(new Percent(80));
    assertThat(validate(ControlItem.ACTIVE_POWER, new Percent(0), 0.0).ok()).isTrue();
  }

  @ParameterizedTest
  @ValueSource(doubles = {-1, 101, 80.5})
  void 유효전력_범위_밖이거나_정수가_아니면_거부(double bad) {
    var r = validate(ControlItem.ACTIVE_POWER, new Percent(bad), 50.0);
    assertThat(r.message()).isEqualTo("유효전력은 정격의 0~100 % 사이 정수로 입력하세요.");
  }

  @Test
  void 무효전력_한계_안_소수_첫째_자리까지_음수_진상_허용() {
    assertThat(validate(ControlItem.REACTIVE_POWER, new Kvar(-37.1), 76.8).setting())
        .isEqualTo(new Kvar(-37.1));
    assertThat(validate(ControlItem.REACTIVE_POWER, new Kvar(37.2), 76.8).message())
        .isEqualTo("무효전력은 -37.1 ~ 37.1 kvar(소수 첫째 자리까지)로 입력하세요.");
    assertThat(validate(ControlItem.REACTIVE_POWER, new Kvar(1.25), 76.8).ok()).isFalse();
    assertThat(validate(ControlItem.REACTIVE_POWER, new Kvar(0), 0.0).message())
        .isEqualTo("유효전력이 없어 무효전력을 지정할 수 없습니다.");
  }

  @Test
  void 역률_0점90에서_1점00_소수_둘째_자리까지_지상_진상() {
    var leading = new PowerFactor(Direction.LEADING, 0.95);
    assertThat(validate(ControlItem.POWER_FACTOR, leading, 10.0).setting()).isEqualTo(leading);
    for (double bad : new double[] {0.89, 1.01, 0.955}) {
      assertThat(
              validate(ControlItem.POWER_FACTOR, new PowerFactor(Direction.LAGGING, bad), 10.0)
                  .ok())
          .isFalse();
    }
    assertThat(validate(ControlItem.POWER_FACTOR, new PowerFactor(Direction.LAGGING, 1), 10.0).ok())
        .isTrue();
  }

  @Test
  void 설정값_모양이_항목과_다르거나_제어_화면_항목이_아니면_거부() {
    assertThat(validate(ControlItem.ACTIVE_POWER, new Kvar(1), 10.0).message())
        .isEqualTo("설정값이 제어 항목과 맞지 않습니다.");
    assertThat(validate(ControlItem.INVERTER_STOP, null, 10.0).ok()).isFalse();
  }

  @Test
  void OLD_인버터와_처리_중_요청은_막는다() {
    assertThat(blockReason(false, false)).contains("OLD");
    assertThat(blockReason(true, true)).contains("처리 중");
    assertThat(blockReason(true, false)).isNull();
  }

  @Test
  void 역률은_P_나누기_피상전력_유효전력이_없으면_null() {
    assertThat(powerFactor(80, 0)).isEqualTo(1.0);
    assertThat(powerFactor(90, -43.6)).isCloseTo(0.9, org.assertj.core.data.Offset.offset(0.001));
    assertThat(powerFactor(0, 0)).isNull();
    assertThat(powerFactor(-1, 3)).isNull();
  }

  @Test
  void 설정값을_펼쳤다가_되돌린다() {
    for (ControlSetting s :
        java.util.List.of(
            new Percent(80),
            new Kvar(-12.5),
            new PowerFactor(Direction.LEADING, 0.95),
            new Mppt())) {
      assertThat(ControlSetting.of(s.flat())).isEqualTo(s);
    }
    assertThat(new PowerFactor(Direction.LAGGING, 0.9).flat())
        .isEqualTo(new ControlSetting.Flat("power_factor", 0.9, "lagging"));
    assertThat(ControlSetting.of(new ControlSetting.Flat("percent", null, null))).isNull();
    assertThat(ControlSetting.of(new ControlSetting.Flat("power_factor", 0.95, "up"))).isNull();
    assertThat(ControlSetting.of(new ControlSetting.Flat("watt", 1.0, null))).isNull();
    assertThat(ControlSetting.of(new ControlSetting.Flat("kvar", Double.NaN, null))).isNull();
    assertThat(ControlSetting.of(null)).isNull();
  }
}
