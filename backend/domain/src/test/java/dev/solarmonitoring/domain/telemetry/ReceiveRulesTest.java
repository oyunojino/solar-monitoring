package dev.solarmonitoring.domain.telemetry;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class ReceiveRulesTest {

  static final Instant END = Instant.parse("2026-06-01T03:00:00Z");

  @Test
  void 구간_끝에서_1분_넘게_늦으면_지연() {
    assertThat(ReceiveRules.isDelayed(END, END.plusSeconds(12))).isFalse();
    assertThat(ReceiveRules.isDelayed(END, END.plusSeconds(60))).isFalse();
    assertThat(ReceiveRules.isDelayed(END, END.plusSeconds(61))).isTrue();
  }

  @Test
  void 지연이면_응답_시간은_구간_끝부터_받은_시각까지() {
    assertThat(ReceiveRules.responseMs(END, END.plusSeconds(12), 180)).isEqualTo(180);
    assertThat(ReceiveRules.responseMs(END, END.plusSeconds(600), 180)).isEqualTo(600_000);
  }

  @Test
  void 로그는_90일_안만_남긴다() {
    assertThat(ReceiveRules.withinRetention(END.minusSeconds(90L * 86400), END)).isTrue();
    assertThat(ReceiveRules.withinRetention(END.minusSeconds(90L * 86400 + 1), END)).isFalse();
  }

  @Test
  void 계측값은_소수_셋째_자리로_반올림() {
    assertThat(TelemetryReport.r3(1.23456)).isEqualTo(1.235);
  }
}
