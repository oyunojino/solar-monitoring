package dev.solarmonitoring.api.monitoring;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** 실시간 모니터링·대시보드 응답. 프론트 api/types.ts와 같은 모양이며 값은 반올림 전 원값이다. */
public final class MonitoringViews {

  private MonitoringViews() {}

  /** 발전소 선택 목록 (MON-004) */
  public record PlantListItem(String id, String name, double capacityKw, LocalDate installedOn) {}

  public record Weather(String condition, double temperatureC, int precipitationProbability) {}

  public record MaxOutput(double kw, Instant at) {}

  public record InverterRealtime(
      String id,
      String name,
      String status,
      String commStatus,
      Double outputKw,
      Double voltageV,
      Double currentA,
      Double temperatureC,
      MaxOutput todayMaxOutput,
      Double cumulativeEnergyKwh,
      Instant lastReceivedAt) {}

  public record PlantInfo(
      String id, String name, String region, double capacityKw, String voltageType) {}

  public record Grid(String status, Double voltageV) {}

  public record Comm(String status) {}

  public record Operation(String status, Double dcCurrentA) {}

  public record PlantRealtime(
      PlantInfo plant,
      Weather weather,
      Instant updatedAt,
      Grid grid,
      Comm comm,
      Operation operation,
      double currentOutputKw,
      double todayEnergyKwh,
      MaxOutput maxOutput,
      double utilizationPercent,
      double generationHours,
      Double voltageV,
      Double currentA,
      Double irradianceWm2,
      double[] hourlyEnergyKwh,
      List<InverterRealtime> inverters) {}

  /** 대시보드 발전소 현황 */
  public record PlantSnapshot(
      String id,
      String name,
      String region,
      double latitude,
      double longitude,
      double capacityKw,
      Double currentOutputKw,
      Double todayEnergyKwh,
      String commStatus,
      List<String> activeAlarmLevels) {}

  public record DashboardPlantsResponse(Instant measuredAt, List<PlantSnapshot> plants) {}
}
