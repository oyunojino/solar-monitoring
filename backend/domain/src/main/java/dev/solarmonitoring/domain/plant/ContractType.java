package dev.solarmonitoring.domain.plant;

import dev.solarmonitoring.domain.Coded;

/** 판매 계약 유형: 고정가격계약, 현물(SMP+REC) */
public enum ContractType implements Coded {
  FIXED,
  SPOT;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
