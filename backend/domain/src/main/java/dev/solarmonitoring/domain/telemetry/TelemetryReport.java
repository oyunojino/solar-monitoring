package dev.solarmonitoring.domain.telemetry;

import java.time.Instant;
import java.util.List;

/**
 * RTU 주기 보고 하나 (Kafka 토픽 telemetry, 키는 발전소 ID). 통신이 끊긴 인버터는 inverters에서 빠진다.
 *
 * @param sentAt 수신 시각(구간 끝 + 12초, 지연 주입이면 풀린 시각)
 * @param responseMs RTU 응답 시간(ms)
 * @param retried 첫 시도가 시간초과로 실패하고 재시도로 받음
 * @param backfill 과거 데이터 채우기로 보낸 보고
 */
public record TelemetryReport(
    String plantId,
    String rtuId,
    Instant intervalStart,
    Instant intervalEnd,
    Instant sentAt,
    int responseMs,
    boolean retried,
    boolean backfill,
    List<InverterReading> inverters,
    List<SensorReading> sensors,
    List<ModuleReading> mlpe,
    WeatherReading weather) {

  public static final String TOPIC = "telemetry";

  /** 계측값은 소수 셋째 자리까지 보낸다(메시지 크기). 누적값 계산은 반올림 전 값으로 한다. */
  public static double r3(double v) {
    return Math.round(v * 1000) / 1000.0;
  }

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

    public InverterReading {
      activeKw = r3(activeKw);
      reactiveKvar = r3(reactiveKvar);
      voltageR = r3(voltageR);
      voltageS = r3(voltageS);
      voltageT = r3(voltageT);
      currentR = r3(currentR);
      currentS = r3(currentS);
      currentT = r3(currentT);
      dcVoltageV = r3(dcVoltageV);
      dcCurrentA = r3(dcCurrentA);
      temperatureC = r3(temperatureC);
      totalEnergyKwh = r3(totalEnergyKwh);
      energyKwh = r3(energyKwh);
    }
  }

  /** 일사량 센서 계측 */
  public record SensorReading(String deviceId, double irradianceWm2) {
    public SensorReading {
      irradianceWm2 = r3(irradianceWm2);
    }
  }

  /** MLPE 모듈 계측. peakW는 구간 순간 최대출력 */
  public record ModuleReading(String moduleId, double powerW, double peakW, double totalEnergyWh) {
    public ModuleReading {
      powerW = r3(powerW);
      peakW = r3(peakW);
      totalEnergyWh = r3(totalEnergyWh);
    }
  }

  /** 날씨: 상태("맑음"), 기온, 강수확률 */
  public record WeatherReading(
      String condition, double temperatureC, int precipitationProbability) {}

  /** 인버터 목록만 바꾼 보고 */
  public TelemetryReport withInverters(List<InverterReading> list) {
    return new TelemetryReport(
        plantId,
        rtuId,
        intervalStart,
        intervalEnd,
        sentAt,
        responseMs,
        retried,
        backfill,
        list,
        sensors,
        mlpe,
        weather);
  }

  /** 수신 시각만 바꾼 보고(지연·중복 주입) */
  public TelemetryReport withSentAt(Instant at) {
    return new TelemetryReport(
        plantId,
        rtuId,
        intervalStart,
        intervalEnd,
        at,
        responseMs,
        retried,
        backfill,
        inverters,
        sensors,
        mlpe,
        weather);
  }
}
