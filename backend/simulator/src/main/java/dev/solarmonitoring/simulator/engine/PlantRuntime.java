package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.model.Telemetry;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * 발전소 하나의 진행 상태.
 *
 * <ul>
 *   <li>cursor: 다음에 만들 슬롯의 구간 끝
 *   <li>counters: 인버터·모듈 누적 전력량
 *   <li>held: 지연 주입으로 붙잡아 둔 보고(수신 시각이 되면 보낸다)
 * </ul>
 */
public final class PlantRuntime {

  PlantSpec spec;
  Instant cursor;
  final Telemetry.Counters counters;
  final List<TelemetryReport> held = new ArrayList<>();

  public PlantRuntime(PlantSpec spec, Instant cursor, Telemetry.Counters counters) {
    this.spec = spec;
    this.cursor = cursor;
    this.counters = counters;
  }

  public PlantSpec spec() {
    return spec;
  }

  public Instant cursor() {
    return cursor;
  }

  public List<TelemetryReport> held() {
    return List.copyOf(held);
  }

  /** 구성(인버터, 센서, 모듈)이 바뀌면 진행 상태는 두고 구성만 바꾼다. */
  public void update(PlantSpec spec) {
    this.spec = spec;
  }
}
