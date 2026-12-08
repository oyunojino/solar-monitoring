package dev.solarmonitoring.simulator.engine;

import dev.solarmonitoring.simulator.config.SimulatorProperties;
import dev.solarmonitoring.simulator.model.PlantSpec;
import dev.solarmonitoring.simulator.model.PlantSpec.InverterSpec;
import dev.solarmonitoring.simulator.model.PlantSpec.ModuleSpec;
import dev.solarmonitoring.simulator.source.SimulatorSource.InverterRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.ModuleRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.PlantRow;
import dev.solarmonitoring.simulator.source.SimulatorSource.SensorRow;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** DB 기준 정보와 데모 시나리오를 합쳐 발전소 모델 입력을 만든다. 데모 이상 상황(통신 두절, 정전)은 시뮬레이터 시작 시각에서 정한 분만큼 앞선 시각부터 계속된다. */
public final class SpecFactory {

  private SpecFactory() {}

  public static List<PlantSpec> build(
      SimulatorProperties props,
      Instant startedAt,
      List<PlantRow> plants,
      List<InverterRow> inverters,
      List<SensorRow> sensors,
      List<ModuleRow> modules) {
    Map<String, List<InverterRow>> invByPlant =
        inverters.stream().collect(Collectors.groupingBy(InverterRow::plantId));
    Map<String, List<String>> senByPlant =
        sensors.stream()
            .collect(
                Collectors.groupingBy(
                    SensorRow::plantId,
                    Collectors.mapping(SensorRow::deviceId, Collectors.toList())));
    Map<String, List<ModuleRow>> modByPlant =
        modules.stream().collect(Collectors.groupingBy(ModuleRow::plantId));

    List<PlantSpec> specs = new ArrayList<>();
    for (PlantRow p : plants) {
      if (p.rtuId() == null) continue; // RTU가 없으면 보고할 수 없다.
      var sc = props.scenarioOf(p.id());
      boolean demo = props.demoAnomalies();
      List<InverterSpec> invs =
          invByPlant.getOrDefault(p.id(), List.of()).stream()
              .map(i ->
                  InverterSpec.of(
                      p.id(),
                      i.deviceId(),
                      i.seq(),
                      i.ratedKw(),
                      sc.derated().get(i.seq()),
                      demo ? ago(startedAt, sc.inverterCommLostMinutes().get(i.seq())) : null))
              .toList();
      List<ModuleSpec> mods =
          modByPlant.getOrDefault(p.id(), List.of()).stream()
              .map(m -> ModuleSpec.of(p.id(), m.moduleId(), sc.mlpeShaded().contains(m.no())))
              .toList();
      specs.add(
          new PlantSpec(
              p.id(),
              p.rtuId(),
              p.installedOn(),
              p.latitude(),
              p.gridType().voltageType(),
              sc.performance() != null ? sc.performance() : props.defaultPerformance(),
              invs,
              senByPlant.getOrDefault(p.id(), List.of()),
              mods,
              demo ? ago(startedAt, sc.outageMinutes()) : null,
              demo ? ago(startedAt, sc.commLostMinutes()) : null));
    }
    return specs;
  }

  private static Instant ago(Instant from, Integer minutes) {
    return minutes == null ? null : from.minus(Duration.ofMinutes(minutes));
  }
}
