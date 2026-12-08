package dev.solarmonitoring.domain.monitoring;

import dev.solarmonitoring.domain.Coded;

/** 운영 상태 (MON-008). 통신 비정상이면 OLD */
public enum OperationStatus implements Coded {
  RUNNING,
  STOPPED,
  OLD;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
