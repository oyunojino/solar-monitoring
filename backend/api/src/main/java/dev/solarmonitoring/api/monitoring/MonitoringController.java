package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.monitoring.MonitoringViews.DashboardPlantsResponse;
import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantListItem;
import dev.solarmonitoring.api.monitoring.MonitoringViews.PlantRealtime;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 발전소 목록(MON-004), 실시간 모니터링(MON-001~017), 대시보드 */
@RestController
public class MonitoringController {

  private final AccessScope scope;
  private final MonitoringRepository repo;
  private final RealtimeService realtime;
  private final Clock clock;

  public MonitoringController(
      AccessScope scope, MonitoringRepository repo, RealtimeService realtime, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.realtime = realtime;
    this.clock = clock;
  }

  /** 사업자 안에서 볼 수 있는 발전소(이름순). 볼 수 없는 사업자면 403 */
  @GetMapping("/api/plants")
  public List<PlantListItem> plants(@RequestParam(required = false) String businessId) {
    return repo.plants(visible(businessId)).stream()
        .map(p -> new PlantListItem(p.id(), p.name(), p.capacityKw(), p.installedOn()))
        .toList();
  }

  @GetMapping("/api/plants/{plantId}/realtime")
  public PlantRealtime realtime(@PathVariable String plantId) {
    scope.requirePlant(scope.current(), plantId);
    Instant now = clock.instant();
    return calculate(List.of(plantId), now).getFirst().realtime();
  }

  @GetMapping("/api/dashboard/plants")
  public DashboardPlantsResponse dashboard(@RequestParam(required = false) String businessId) {
    Instant now = clock.instant();
    var plants =
        calculate(visible(businessId), now).stream()
            .map(RealtimeCalculator.Result::snapshot)
            .toList();
    return new DashboardPlantsResponse(now, plants);
  }

  private List<String> visible(String businessId) {
    var ids = scope.visiblePlantIds(scope.current(), businessId);
    if (ids == null) throw ApiException.forbidden();
    return ids;
  }

  private List<RealtimeCalculator.Result> calculate(List<String> ids, Instant now) {
    return realtime.calculate(ids, now);
  }
}
