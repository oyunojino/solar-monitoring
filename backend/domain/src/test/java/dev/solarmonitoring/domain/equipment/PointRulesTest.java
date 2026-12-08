package dev.solarmonitoring.domain.equipment;

import static dev.solarmonitoring.domain.equipment.PointRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 프론트 domain/equipment/points.test.ts와 같은 사례(표시 형식 제외) */
class PointRulesTest {

  @Test
  void 인버터_포인트_11개와_단위() {
    assertThat(INVERTER_POINTS)
        .extracting(p -> p.label() + "(" + p.unit() + ")")
        .containsExactly(
            "유효전력(kW)",
            "무효전력(kvar)",
            "R상 전압(V)",
            "S상 전압(V)",
            "T상 전압(V)",
            "R상 전류(A)",
            "S상 전류(A)",
            "T상 전류(A)",
            "내부 온도(℃)",
            "DC 전압(V)",
            "DC 전류(A)");
    assertThat(PointKey.IRRADIANCE.label()).isEqualTo("경사면 일사량");
    assertThat(PointKey.IRRADIANCE.unit()).isEqualTo("W/m²");
    assertThat(pointsOf(DeviceKind.IRRADIANCE_METER)).containsExactly(PointKey.IRRADIANCE);
  }

  @Test
  void 검색_필터_설비_상태_포인트명_부분_일치_공백_대소문자_무시() {
    String id = "INV-001", name = "DC 전압";
    var normal = PointStatus.NORMAL;
    assertThat(matches(id, name, normal, "", null, "")).isTrue();
    assertThat(matches(id, name, normal, null, null, " dc ")).isTrue();
    assertThat(matches(id, name, normal, "", null, "전류")).isFalse();
    assertThat(matches(id, name, normal, "INV-002", null, "")).isFalse();
    assertThat(matches(id, name, normal, "", PointStatus.OLD, "")).isFalse();
  }
}
