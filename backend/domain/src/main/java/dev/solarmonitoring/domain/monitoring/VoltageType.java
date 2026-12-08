package dev.solarmonitoring.domain.monitoring;

import dev.solarmonitoring.domain.Coded;

/** 전압 기준 (MON-006). 선간전압 또는 상전압 */
public enum VoltageType implements Coded {
  LINE,
  PHASE;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
