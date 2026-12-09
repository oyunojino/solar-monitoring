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

  /** 제어 요청 본문. setting은 ControlSetting JSON(기동·정지는 null) */
  public record ControlRequestBody(String inverterId, String item, JsonNode setting) {}

  public record IvScanRequestBody(String inverterId) {}

  public record ScanInfo(String id, Instant at, double irradianceWm2) {}

  /** points는 [{"v":..,"i":..}]. 스캔이 없으면 빈 배열 */
  public record StringInfo(String no, String name, JsonNode points) {}

  /** 스트링 정보와 마지막으로 완료된 스캔 (IVS-007·008) */
  public record InverterStrings(String inverterId, ScanInfo scan, List<StringInfo> strings) {}
}
