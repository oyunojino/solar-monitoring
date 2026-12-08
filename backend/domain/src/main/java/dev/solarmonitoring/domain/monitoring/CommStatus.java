package dev.solarmonitoring.domain.monitoring;

import dev.solarmonitoring.domain.Coded;

/** 통신 상태 (MON-007) */
public enum CommStatus implements Coded {
  NORMAL,
  ABNORMAL;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
