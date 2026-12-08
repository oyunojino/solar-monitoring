package dev.solarmonitoring.domain.plant;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.monitoring.VoltageType;

/** 계통 연계 방식. 저압은 상전압, 고압은 선간전압으로 계통 상태를 판정한다(MON-006). */
public enum GridType implements Coded {
  HIGH,
  LOW;

  public VoltageType voltageType() {
    return this == LOW ? VoltageType.PHASE : VoltageType.LINE;
  }

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
