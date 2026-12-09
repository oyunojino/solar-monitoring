package dev.solarmonitoring.api.mlpe;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** MLPE 응답 (MLPE-001~006). 프론트 api/types.ts와 같은 모양이며 값은 반올림 전 원값이다. */
public final class MlpeViews {

  private MlpeViews() {}

  public record MlpePlant(
      String id,
      String name,
      double capacityKw,
      LocalDate installedOn,
      int moduleCount,
      int zoneCount) {}

  public record Zone(String id, String name, int rows, int cols) {}

  public record Module(
      String id, int no, String zoneId, int row, int col, int stringNo, int order) {}

  public record Layout(
      String plantId, int ratedW, int stringCount, List<Zone> zones, List<Module> modules) {}

  public record ModulePower(String id, double powerW, double todayKwh) {}

  public record Realtime(String plantId, Instant measuredAt, List<ModulePower> modules) {}

  public record ModuleEnergy(String id, double energyKwh) {}

  public record History(
      String plantId, String unit, String key, boolean inProgress, List<ModuleEnergy> modules) {}

  public record TrendPoint(Instant start, Double actualKwh, Double energyKwh, Double maxW) {}

  public record Trend(
      String plantId, String moduleId, String unit, String key, List<TrendPoint> points) {}
}
