package dev.solarmonitoring.domain.period;

import dev.solarmonitoring.domain.Coded;

/** 조회할 수 있는 기간인지 */
public enum PeriodCheck implements Coded {
  OK,
  INVALID,
  BEFORE_INSTALL,
  FUTURE;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
