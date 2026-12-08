package dev.solarmonitoring.ingest;

import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.InverterReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.ModuleReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.SensorReading;
import dev.solarmonitoring.domain.telemetry.TelemetryReport.WeatherReading;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** 테스트용 RTU 보고 */
final class Reports {

  private Reports() {}

  /**
   * 구간 끝 end, 수신 end + 12초. 인버터마다 출력(kW), 전압은 380V(정전이면 0.4V).
   *
   * @param kw 인버터 ID → 출력
   */
  static TelemetryReport report(
      String plantId,
      Instant end,
      Map<String, Double> kw,
      String sensorId,
      double irradiance,
      boolean outage,
      boolean backfill) {
    double v = outage ? 0.4 : 380;
    List<InverterReading> inverters =
        kw.entrySet().stream()
            .sorted(Map.Entry.comparingByKey())
            .map(e ->
                new InverterReading(
                    e.getKey(),
                    InverterReading.NORMAL,
                    e.getValue(),
                    0.5,
                    v,
                    v,
                    v,
                    10,
                    10,
                    10,
                    650,
                    e.getValue() * 1000 / 650,
                    30,
                    1000,
                    e.getValue() / 12))
            .toList();
    return new TelemetryReport(
        plantId,
        "rtu-" + plantId,
        end.minus(Duration.ofMinutes(5)),
        end,
        end.plusSeconds(12),
        150,
        false,
        backfill,
        inverters,
        sensorId == null ? List.of() : List.of(new SensorReading(sensorId, irradiance)),
        List.of(new ModuleReading("M01", 200, 205, 5000)),
        new WeatherReading("맑음", 20, 10));
  }
}
