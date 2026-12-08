package dev.solarmonitoring.domain.alarm;

import dev.solarmonitoring.domain.Coded;

/** 알람 등급 (ALM-004) */
public enum AlarmLevel implements Coded {
  CRITICAL,
  WARNING,
  INFO;

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
