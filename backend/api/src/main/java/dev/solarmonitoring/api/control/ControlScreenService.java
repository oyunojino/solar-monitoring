package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.control.ControlRepository.RequestRow;
import dev.solarmonitoring.api.control.ControlViews.ControlRequest;
import dev.solarmonitoring.api.control.ControlViews.InverterControlStatus;
import dev.solarmonitoring.api.control.ControlViews.IvScan;
import dev.solarmonitoring.api.control.ControlViews.PlantControl;
import dev.solarmonitoring.api.monitoring.MonitoringViews.InverterRealtime;
import dev.solarmonitoring.api.monitoring.RealtimeService;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/** 발전소 제어 화면 데이터 (CTL-003~007, IVS-001~003) */
@Service
public class ControlScreenService {

  /** 추이 1시간 + 마지막 구간이 조금 늦게 들어온 경우 */
  static final Duration READ_BACK = Duration.ofMinutes(80);

  private final RealtimeService realtime;
  private final ControlRepository repo;
  private final JsonMapper json;

  public ControlScreenService(RealtimeService realtime, ControlRepository repo, JsonMapper json) {
    this.realtime = realtime;
    this.repo = repo;
    this.json = json;
  }

  public PlantControl screen(String plantId, Instant now) {
    var rt = realtime.calculate(List.of(plantId), now).getFirst().realtime();
    Map<String, InverterRealtime> byId =
        rt.inverters().stream()
            .collect(Collectors.toMap(InverterRealtime::id, Function.identity()));
    var operations = repo.operations(plantId, now.minus(READ_BACK), now);
    var stopped = repo.stopped(plantId);
    var pending = repo.pending(plantId);
    List<InverterControlStatus> inverters =
        repo.inverters(plantId).stream()
            .filter(inv -> byId.containsKey(inv.id()))
            .map(inv ->
                ControlScreenCalculator.inverter(
                    inv,
                    byId.get(inv.id()),
                    operations.getOrDefault(inv.id(), List.of()),
                    stopped.contains(inv.id()),
                    pending.stream()
                        .filter(r -> r.deviceId().equals(inv.id()) && !r.scan())
                        .findFirst()
                        .map(this::controlView)
                        .orElse(null),
                    pending.stream()
                        .filter(r -> r.deviceId().equals(inv.id()) && r.scan())
                        .findFirst()
                        .map(ControlScreenService::scanView)
                        .orElse(null)))
            .toList();
    return new PlantControl(
        rt.plant(), rt.weather(), rt.updatedAt(), rt.irradianceWm2(), inverters);
  }

  public ControlRequest controlView(RequestRow r) {
    return new ControlRequest(
        String.valueOf(r.id()),
        r.plantId(),
        r.deviceId(),
        r.inverterName(),
        r.item(),
        r.setting() == null ? null : json.readTree(r.setting()),
        r.requestedAt(),
        r.status(),
        r.finishedAt());
  }

  public static IvScan scanView(RequestRow r) {
    return new IvScan(
        String.valueOf(r.id()),
        r.plantId(),
        r.deviceId(),
        r.inverterName(),
        r.requestedAt(),
        r.status(),
        r.finishedAt());
  }
}
