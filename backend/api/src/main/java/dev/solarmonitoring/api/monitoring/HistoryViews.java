package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.MonitoringViews.MaxOutput;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** 발전소 기간 조회 응답 (PMON-002~013). 프론트 api/types.ts의 PlantHistory와 같은 모양이며 값은 반올림 전 원값이다. */
public final class HistoryViews {

  private HistoryViews() {}

  public record HistoryBucket(Instant start, Double energyKwh, boolean inProgress) {}

  public record InverterHistory(
      String id, String name, double energyKwh, MaxOutput maxOutput, Double availabilityPercent) {}

  public record PlantInfo(String id, String name, double capacityKw, LocalDate installedOn) {}

  public record Comparison(
      Instant start, Instant until, Double previousEnergyKwh, Double changePercent) {}

  public record Peak(double energyKwh, Instant start) {}

  public record DailyAverage(Double energyKwh, int days) {}

  public record PlantHistory(
      PlantInfo plant,
      String unit,
      String key,
      Instant start,
      Instant end,
      Instant until,
      boolean inProgress,
      double totalEnergyKwh,
      Comparison comparison,
      Peak peak,
      DailyAverage dailyAverage,
      MaxOutput maxOutput,
      double cumulativeEnergyKwh,
      List<HistoryBucket> series,
      List<InverterHistory> inverters) {}
}
