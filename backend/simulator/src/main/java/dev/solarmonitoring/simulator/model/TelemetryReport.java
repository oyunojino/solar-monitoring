package dev.solarmonitoring.simulator.model;

import java.time.Instant;
import java.util.List;

/**
 * RTU 주기 보고 하나 (Kafka 토픽 telemetry, 키는 발전소 ID). 통신이 끊긴 인버터는 inverters에서 빠진다.
 *
 * @param sentAt 수신 시각(구간 끝 + 12초, 지연 주입이면 풀린 시각)
 * @param retried 첫 시도가 시간초과로 실패하고 재시도로 받음
 * @param backfill 과거 데이터 채우기로 보낸 보고
 */
public record TelemetryReport(
    String plantId,
    String rtuId,
    Instant intervalStart,
    Instant intervalEnd,
    Instant sentAt,
    boolean retried,
    boolean backfill,
    List<InverterReading> inverters,
    List<SensorReading> sensors,
    List<ModuleReading> mlpe,
    WeatherReading weather) {

  public static final String TOPIC = "telemetry";

  /** 인버터 계측. state는 normal 또는 fault(장애) */
  public record InverterReading(
      String deviceId,
      String state,
      double activeKw,
      double reactiveKvar,
      double voltageR,
      double voltageS,
      double voltageT,
      double currentR,
      double currentS,
      double currentT,
      double dcVoltageV,
      double dcCurrentA,
      double temperatureC,
      double totalEnergyKwh,
      double energyKwh) {

    public static final String NORMAL = "normal";
    public static final String FAULT = "fault";
  }

  /** 일사량 센서 계측 */
  public record SensorReading(String deviceId, double irradianceWm2) {}

  /** MLPE 모듈 계측. peakW는 구간 순간 최대출력 */
  public record ModuleReading(String moduleId, double powerW, double peakW, double totalEnergyWh) {}

  /** 날씨: 상태("맑음"), 기온, 강수확률 */
  public record WeatherReading(
      String condition, double temperatureC, int precipitationProbability) {}

  /** 메시지를 같은 내용으로 다시 만든다(중복 주입용 아님, 지연 주입에서 수신 시각만 바꿀 때) */
  public TelemetryReport withSentAt(Instant at) {
    return new TelemetryReport(
        plantId,
        rtuId,
        intervalStart,
        intervalEnd,
        at,
        retried,
        backfill,
        inverters,
        sensors,
        mlpe,
        weather);
  }
}
