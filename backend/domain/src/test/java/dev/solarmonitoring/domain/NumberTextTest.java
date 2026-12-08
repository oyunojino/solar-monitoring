package dev.solarmonitoring.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NumberTextTest {

  @Test
  void JSON_숫자를_JavaScript_String과_같은_글자로() {
    assertThat(NumberText.of(499.0)).isEqualTo("499");
    assertThat(NumberText.of(0.1)).isEqualTo("0.1");
    assertThat(NumberText.of(12.34)).isEqualTo("12.34");
    assertThat(NumberText.of(-1.0)).isEqualTo("-1");
    assertThat(NumberText.of(10000.0)).isEqualTo("10000");
    assertThat(NumberText.of(-0.0)).isEqualTo("0");
    assertThat(NumberText.of(null)).isEmpty();
  }

  @Test
  void 소수_첫째_자리까지의_0_이상_숫자() {
    assertThat(NumberText.parseDecimal1(" 10.5 ")).isEqualTo(10.5);
    assertThat(NumberText.parseDecimal1("1.25")).isNull();
    assertThat(NumberText.parseDecimal1("-1")).isNull();
    assertThat(NumberText.parseDecimal1("")).isNull();
  }
}
