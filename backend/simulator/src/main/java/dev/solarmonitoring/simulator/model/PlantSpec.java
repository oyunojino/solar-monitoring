package dev.solarmonitoring.simulator.model;

import dev.solarmonitoring.domain.monitoring.VoltageType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * 시뮬레이션할 발전소 하나. DB 기준 정보와 데모 시나리오를 합친 값이다.
 *
 * @param performance 정격 대비 평균 발전 성능(일사·손실 반영)
 * @param outageAt 이 시각 이후 정전(없으면 null)
 * @param commLostAt 이 시각 이후 발전소 전체 통신 두절(없으면 null)
 */
public record PlantSpec(
    String plantId,
    String rtuId,
    LocalDate installedOn,
    double latitude,
    VoltageType voltageType,
    double performance,
    List<InverterSpec> inverters,
    List<String> irradianceSensorIds,
    List<ModuleSpec> modules,
    Instant outageAt,
    Instant commLostAt) {

  public int hash() {
    return Rng.hashOf(plantId);
  }

  /** 인버터. modelId는 가짜 API와 같은 값을 내기 위한 해시용 이름("p-haessal1-inv1") */
  public record InverterSpec(
      String deviceId,
      int seq,
      double ratedKw,
      double derate,
      double tripRate,
      Instant commLostAt,
      String modelId) {

    public int hash() {
      return Rng.hashOf(modelId);
    }

    /** 출력 저하(derate &lt; 1) 인버터는 자주 멈춘다(트립 6%). 아니면 0.4~1% */
    public static InverterSpec of(
        String plantId,
        String deviceId,
        int seq,
        double ratedKw,
        Double derated,
        Instant commLostAt) {
      String modelId = plantId + "-inv" + seq;
      double tripRate = derated != null ? 0.06 : 0.004 + (Rng.hashOf(modelId) % 7) / 1000.0;
      return new InverterSpec(
          deviceId, seq, ratedKw, derated != null ? derated : 1, tripRate, commLostAt, modelId);
    }
  }

  /** MLPE 모듈. factor는 W per (W/m²) */
  public record ModuleSpec(String moduleId, double factor, int meterHash, int peakHash) {

    public static final double RATED_W = 550;
    private static final double EFFICIENCY = 0.93;
    private static final double SHADE = 0.55;

    /** 정격 × 효율 × 개체 차이(±4%) × 그늘 */
    public static ModuleSpec of(String plantId, String moduleId, boolean shaded) {
      String key = plantId + "-" + moduleId;
      double spread = 1 + (Rng.mix(Rng.hashOf(key), 1, 3) - 0.5) * 0.08;
      double factor = RATED_W / 1000 * EFFICIENCY * spread * (shaded ? SHADE : 1);
      return new ModuleSpec(moduleId, factor, Rng.hashOf(key + "-m"), Rng.hashOf(key + "-p"));
    }
  }
}
