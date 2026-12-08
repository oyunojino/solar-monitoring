package dev.solarmonitoring.simulator.model;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * 5분 구간 하나의 발전 결과.
 *
 * @param s 그날 슬롯 번호(1~288). 구간 끝 = 그날 0시 + 5분 × s
 * @param outputs 인버터별 출력. 통신 두절로 보내지 못하면 kw가 null
 */
public record Slot(
    LocalDate day,
    int s,
    Instant intervalStart,
    Instant intervalEnd,
    double sun,
    double weatherFactor,
    Weather weather,
    double irradianceWm2,
    boolean outage,
    List<Output> outputs) {

  public record Output(PlantSpec.InverterSpec inverter, Double kw, boolean fault) {}

  /** 하나라도 받은 인버터가 있는지(없으면 RTU 응답 없음) */
  public boolean received() {
    return outputs.isEmpty() || outputs.stream().anyMatch(o -> o.kw() != null);
  }
}
