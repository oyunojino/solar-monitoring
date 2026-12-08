package dev.solarmonitoring.domain.control;

import dev.solarmonitoring.domain.Coded;

/** 제어 항목. 제어(CTL-006), IV 스캔, 기동·정지(IVS-005·006)가 기록한다. */
public enum ControlItem implements Coded {
  ACTIVE_POWER,
  REACTIVE_POWER,
  POWER_FACTOR,
  IV_SCAN,
  INVERTER_START,
  INVERTER_STOP;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
