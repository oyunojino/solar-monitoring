package dev.solarmonitoring.domain.equipment;

import static dev.solarmonitoring.domain.equipment.DeviceRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 프론트 domain/equipment/devices.test.ts와 같은 사례(표시 형식 제외) */
class DeviceRulesTest {

  @Test
  void 인버터_모델명과_정격_0점1에서_1000kW() {
    assertThat(check(DeviceType.INVERTER, " SV-100K ", "100").value())
        .isEqualTo(new DeviceInput(DeviceType.INVERTER, "SV-100K", 100.0));
    assertThat(check(DeviceType.INVERTER, "", "").errors())
        .containsExactly(
            java.util.Map.entry("model", "모델명을 입력하세요."),
            java.util.Map.entry("ratedKw", "값을 입력하세요."));
    assertThat(check(DeviceType.INVERTER, "가".repeat(31), "1000.1").errors())
        .containsEntry("model", "30자 이하로 입력하세요.")
        .containsEntry("ratedKw", "0.1~1,000 kW 사이로 입력하세요.");
    assertThat(check(DeviceType.INVERTER, "A", "1.25").errors().get("ratedKw"))
        .isEqualTo("숫자를 소수 첫째 자리까지 입력하세요.");
  }

  @Test
  void 센서는_정격_없음() {
    assertThat(check(DeviceType.IRRADIANCE_SENSOR, "IR-100", "abc").value())
        .isEqualTo(new DeviceInput(DeviceType.IRRADIANCE_SENSOR, "IR-100", null));
  }

  @Test
  void 설비_ID와_인버터_화면_이름() {
    assertThat(deviceId(DeviceType.INVERTER, 66)).isEqualTo("INV-066");
    assertThat(deviceId(DeviceType.TEMPERATURE_SENSOR, 1)).isEqualTo("SEN-001");
    assertThat(inverterName(4)).isEqualTo("INV-04");
  }
}
