package dev.solarmonitoring.domain.monitoring;

import dev.solarmonitoring.domain.Coded;

/** 계통 상태 (MON-006) */
public enum GridStatus implements Coded {
  NORMAL,
  OUTAGE,
  ABNORMAL_VOLTAGE;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
