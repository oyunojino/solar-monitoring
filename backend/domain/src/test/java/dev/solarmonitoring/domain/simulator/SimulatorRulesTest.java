package dev.solarmonitoring.domain.simulator;

import static dev.solarmonitoring.domain.simulator.SimulatorRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 프론트 domain/simulator/rules.test.ts의 주입 사례(알람 구간 사례는 B4에서 시뮬레이터와 함께) */
class SimulatorRulesTest {

  @Test
  void 지속_시간은_1에서_60분_정수() {
    assertThat(checkDuration(" 10 ")).isEqualTo(new DurationCheck(10, null));
    assertThat(checkDuration("").error()).isEqualTo("지속 시간을 입력하세요.");
    assertThat(checkDuration("60").ok()).isTrue();
    assertThat(checkDuration(1.5).error()).isEqualTo("1~60분 사이 정수로 입력하세요.");
    assertThat(checkDuration(30.0).minutes()).isEqualTo(30);
  }

  @ParameterizedTest
  @ValueSource(strings = {"0", "61", "1.5", "-3", "abc", "99999999999"})
  void 범위_밖이거나_정수가_아니면_거부(String bad) {
    assertThat(checkDuration(bad).error()).isEqualTo("1~60분 사이 정수로 입력하세요.");
  }

  @Test
  void 대상별_유형_장애는_인버터만() {
    assertThat(typesFor(TargetKind.INVERTER))
        .containsExactly(InjectionType.FAULT, InjectionType.DELAY, InjectionType.DUPLICATE);
    assertThat(typesFor(TargetKind.RTU))
        .containsExactly(InjectionType.DELAY, InjectionType.DUPLICATE);
  }

  @Test
  void 진행_종료() {
    var end = Instant.ofEpochSecond(600);
    assertThat(isRunning(end, Instant.ofEpochSecond(540))).isTrue();
    assertThat(isRunning(end, end)).isFalse();
  }
}
