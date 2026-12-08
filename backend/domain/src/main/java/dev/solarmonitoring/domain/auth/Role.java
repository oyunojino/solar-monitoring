package dev.solarmonitoring.domain.auth;

import dev.solarmonitoring.domain.Coded;

/** 역할 (AUTH-002): 관리자, 운영자, 고객(발전소 소유주) */
public enum Role implements Coded {
  ADMIN,
  OPERATOR,
  CUSTOMER;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
