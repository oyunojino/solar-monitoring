package dev.solarmonitoring.domain.monitoring;

import dev.solarmonitoring.domain.Coded;

/** 인버터 상태(표의 상태 열) */
public enum InverterStatus implements Coded {
  FAULT,
  COMM_LOSS,
  LOW_GENERATION,
  STOPPED,
  OK,
  OLD;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
