package dev.solarmonitoring.domain.simulator;

import dev.solarmonitoring.domain.Coded;

/** 이상 상황 주입 유형 (SIM-002): 장애, 지연, 중복 데이터 */
public enum InjectionType implements Coded {
  FAULT,
  DELAY,
  DUPLICATE;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
