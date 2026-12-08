package dev.solarmonitoring.domain.equipment;

import dev.solarmonitoring.domain.Coded;

/** 설비 포인트 (PNT-001): 이름과 단위 */
public enum PointKey implements Coded {
  ACTIVE_POWER("유효전력", "kW"),
  REACTIVE_POWER("무효전력", "kvar"),
  VOLTAGE_R("R상 전압", "V"),
  VOLTAGE_S("S상 전압", "V"),
  VOLTAGE_T("T상 전압", "V"),
  CURRENT_R("R상 전류", "A"),
  CURRENT_S("S상 전류", "A"),
  CURRENT_T("T상 전류", "A"),
  TEMPERATURE("내부 온도", "℃"),
  DC_VOLTAGE("DC 전압", "V"),
  DC_CURRENT("DC 전류", "A"),
  IRRADIANCE("경사면 일사량", "W/m²");

  private final String label;
  private final String unit;

  PointKey(String label, String unit) {
    this.label = label;
    this.unit = unit;
  }

  public String label() {
    return label;
  }

  public String unit() {
    return unit;
  }

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
