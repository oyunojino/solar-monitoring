package dev.solarmonitoring.domain.equipment;

/** 검사를 통과한 설비 입력. 센서는 정격이 없다. */
public record DeviceInput(DeviceType type, String model, Double ratedKw) {}
