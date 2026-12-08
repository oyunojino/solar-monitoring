package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** 실시간 계산에 쓰는 DB 값 */
public final class MonitoringData {

  private MonitoringData() {}

  public record Plant(
      String id,
      String businessId,
      String name,
      String region,
      double latitude,
      double longitude,
      double capacityKw,
      LocalDate installedOn,
      VoltageType voltageType) {}

  /** 발전소에 연결된 인버터. name은 "INV-01" */
  public record Inverter(String id, String plantId, String name) {}

  /** 인버터 5분 계측 한 줄. time은 구간 시작 */
  public record Reading(
      String deviceId,
      Instant time,
      Instant receivedAt,
      double activeKw,
      double voltageR,
      double voltageS,
      double voltageT,
      double currentR,
      double currentS,
      double currentT,
      double dcCurrentA,
      double temperatureC,
      double totalEnergyKwh,
      double energyKwh) {}

  /** 해제되지 않은 알람. deviceId는 발전소 알람이면 null */
  public record ActiveAlarm(String plantId, String deviceId, AlarmType type, String level) {}

  public record WeatherRow(String condition, double temperatureC, int precipitationProbability) {}

  /** 발전소 하나의 계산 입력 */
  public record PlantInput(
      Plant plant,
      List<Inverter> inverters,
      List<Reading> readings,
      Double irradianceWm2,
      WeatherRow weather,
      List<ActiveAlarm> alarms) {}
}
