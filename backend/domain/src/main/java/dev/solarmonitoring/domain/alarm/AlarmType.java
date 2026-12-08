package dev.solarmonitoring.domain.alarm;

import dev.solarmonitoring.domain.Coded;

/** 알람 유형과 등급 (ALM-004): 긴급(계통 이상, 인버터 고장), 경고(통신 두절), 정보(발전 저하) */
public enum AlarmType implements Coded {
  COMM_LOSS(AlarmLevel.WARNING),
  GRID_FAULT(AlarmLevel.CRITICAL),
  INVERTER_FAULT(AlarmLevel.CRITICAL),
  LOW_GENERATION(AlarmLevel.INFO);

  private final AlarmLevel level;

  AlarmType(AlarmLevel level) {
    this.level = level;
  }

  public AlarmLevel level() {
    return level;
  }

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
