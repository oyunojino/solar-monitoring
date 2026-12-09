package dev.solarmonitoring.api.simulator;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;

/** 시뮬레이터 응답 (SIM-001 ~ 003). 프론트 api/types.ts와 같은 모양이다. */
public final class SimulatorViews {

  private SimulatorViews() {}

  /** since: 마지막으로 시작·정지한 시각. 처음부터 실행 중이면 null */
  public record SimPlant(
      String plantId,
      String plantName,
      boolean running,
      Instant since,
      String weather,
      int inverterCount,
      String rtuName) {}

  public record SimulatorStatus(int intervalSec, List<SimPlant> plants) {}

  /** RTU면 inverter는 없다(JSON에서 빠진다) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Target(String kind, Integer inverter) {}

  /** requestedBy는 요청한 사람 이름 */
  public record SimInjectionRecord(
      String id,
      String plantId,
      String plantName,
      Target target,
      String targetName,
      String type,
      Instant startedAt,
      Instant endsAt,
      String status,
      String requestedBy) {}
}
