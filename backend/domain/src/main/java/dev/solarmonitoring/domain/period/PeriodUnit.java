package dev.solarmonitoring.domain.period;

import dev.solarmonitoring.domain.Coded;

/** 조회 단위 (PMON-001): 일간, 월간, 년간 */
public enum PeriodUnit implements Coded {
  DAY,
  MONTH,
  YEAR;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
