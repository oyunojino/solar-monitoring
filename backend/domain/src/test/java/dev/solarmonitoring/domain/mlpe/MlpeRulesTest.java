package dev.solarmonitoring.domain.mlpe;

import static dev.solarmonitoring.domain.mlpe.MlpeRules.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 프론트 domain/mlpe/rules.test.ts와 같은 사례(표시 형식 제외) */
class MlpeRulesTest {

  static ModuleValue v(String id, String zoneId, double value) {
    return new ModuleValue(id, zoneId, value);
  }

  @Test
  void 저발전은_같은_구역_평균의_70퍼센트_미만() {
    // A 평균 300 → 기준 210, B 평균 100 → 기준 70
    var values =
        List.of(
            v("M01", "A", 400),
            v("M02", "A", 300),
            v("M03", "A", 209),
            v("M04", "A", 291),
            v("M05", "B", 100),
            v("M06", "B", 130),
            v("M07", "B", 70));
    assertThat(zoneAverages(values).get("A")).isEqualTo(300);
    assertThat(lowModules(values)).containsExactly("M03");
  }

  @Test
  void 칠십퍼센트와_같으면_저발전이_아니다() {
    assertThat(lowModules(List.of(v("a", "Z", 100), v("b", "Z", 70), v("c", "Z", 130)))).isEmpty();
  }

  @Test
  void 구역_평균이_0이면_판정하지_않는다() {
    assertThat(lowModules(List.of(v("a", "Z", 0), v("b", "Z", 0)))).isEmpty();
  }

  @Test
  void 최고_모듈은_가장_큰_값_같으면_앞_모듈_모두_0이면_없음() {
    assertThat(topModule(List.of(v("M01", "A", 5), v("M02", "B", 7), v("M03", "B", 7))).id())
        .isEqualTo("M02");
    assertThat(topModule(List.of(v("M01", "A", 0)))).isNull();
  }

  @Test
  void 발전량은_출력의_시간_적분_실발전량은_누적_전력량_차이() {
    // 600 W로 5분씩 12번 = 1시간 = 0.6 kWh
    assertThat(integrateEnergyKwh(Collections.nCopies(12, 600.0), 5)).isCloseTo(0.6, within(1e-9));
    assertThat(meterDeltaKwh(1_000_000, 1_000_612)).isCloseTo(0.612, within(1e-9));
    assertThat(meterDeltaKwh(10, 5)).isZero();
  }

  @Test
  void 정격_대비_퍼센트와_모듈_이름() {
    assertThat(percentOfRated(508.2, 550)).isCloseTo(92.4, within(0.05));
    assertThat(percentOfRated(1, 0)).isZero();
    assertThat(moduleName(7)).isEqualTo("M07");
  }
}
