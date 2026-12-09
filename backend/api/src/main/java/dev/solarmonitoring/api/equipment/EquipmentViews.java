package dev.solarmonitoring.api.equipment;

import java.time.Instant;
import java.util.List;

/** 설비 포인트(PNT-001)와 RTU(RTU-001·002) 응답. 프론트 api/types.ts와 같은 모양이다. */
public final class EquipmentViews {

  private EquipmentViews() {}

  public record EquipmentDevice(String id, String name, String kind) {}

  public record EquipmentPoint(
      String deviceId,
      String deviceName,
      String key,
      String name,
      String unit,
      Double value,
      Instant receivedAt,
      String status) {}

  public record PlantRef(String id, String name) {}

  public record PlantPoints(
      PlantRef plant,
      Instant updatedAt,
      List<EquipmentDevice> devices,
      List<EquipmentPoint> points) {}

  public record Rtu(
      String id,
      String name,
      String plantId,
      String plantName,
      String commStatus,
      Instant lastReceivedAt,
      int deviceCount) {}

  public record RtuLog(
      String id, Instant at, String type, String result, Integer responseMs, String message) {}

  /** 페이지와 실제 적용한 기간(YYYY-MM-DD, 둘 다 포함) */
  public record RtuLogPage(
      List<RtuLog> items, int page, int size, long total, String from, String to) {}
}
