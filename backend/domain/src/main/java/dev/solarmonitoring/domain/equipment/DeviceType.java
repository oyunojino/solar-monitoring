package dev.solarmonitoring.domain.equipment;

import dev.solarmonitoring.domain.Coded;

/** 설비 종류 (DEV-001) */
public enum DeviceType implements Coded {
  INVERTER,
  IRRADIANCE_SENSOR,
  TEMPERATURE_SENSOR;

  public boolean isSensor() {
    return this != INVERTER;
  }

  @Override
  public String code() {
    return Coded.lower(this);
  }
}
