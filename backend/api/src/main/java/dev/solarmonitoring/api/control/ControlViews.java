package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantInfo;
import dev.solarmonitoring.api.monitoring.MonitoringViews.Weather;
import java.time.Instant;
import java.util.List;
import tools.jackson.databind.JsonNode;

/** 제어·IV 스캔 응답. 프론트 api/types.ts와 같은 모양이다. */
public final class ControlViews {

  private ControlViews() {}

  /** 제어·기동정지 요청 진행. setting은 ControlSetting JSON(기동·정지는 null) */
  public record ControlRequest(
      String id,
      String plantId,
      String inverterId,
      String inverterName,
      String item,
      JsonNode setting,
      Instant requestedAt,
      String status,
      Instant finishedAt) {}

  public record IvScan(
      String id,
      String plantId,
      String inverterId,
      String inverterName,
      Instant requestedAt,
      String status,
      Instant finishedAt) {}

  /** 운전 추이 한 점. at은 구간 끝 */
  public record OperationPoint(
      Instant at, double activeKw, double reactiveKvar, Double powerFactor) {}

  public record InverterControlStatus(
      String id,
      String name,
      String commStatus,
      double ratedKw,
      Double activeKw,
      Double reactiveKvar,
      Double powerFactor,
      Instant lastReceivedAt,
      Double dcCurrentA,
      boolean stopped,
      ControlRequest pending,
      IvScan pendingScan,
      List<OperationPoint> trend) {}

  public record PlantControl(
      PlantInfo plant,
      Weather weather,
      Instant updatedAt,
      Double irradianceWm2,
      List<InverterControlStatus> inverters) {}
}
