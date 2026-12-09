package dev.solarmonitoring.api.mlpe;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.mlpe.MlpeViews.History;
import dev.solarmonitoring.api.mlpe.MlpeViews.Layout;
import dev.solarmonitoring.api.mlpe.MlpeViews.MlpePlant;
import dev.solarmonitoring.api.mlpe.MlpeViews.ModuleEnergy;
import dev.solarmonitoring.api.mlpe.MlpeViews.ModulePower;
import dev.solarmonitoring.api.mlpe.MlpeViews.Realtime;
import dev.solarmonitoring.api.mlpe.MlpeViews.Trend;
import dev.solarmonitoring.api.monitoring.MonitoringData.Plant;
import dev.solarmonitoring.api.monitoring.MonitoringRepository;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.period.Period;
import dev.solarmonitoring.domain.period.PeriodCheck;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** MLPE 조회 (MLPE-001~006). 최고·저발전 모듈(MLPE-007)은 화면이 계산한다. */
@RestController
public class MlpeController {

  private final AccessScope scope;
  private final MlpeRepository repo;
  private final MonitoringRepository monitoring;
  private final Clock clock;

  public MlpeController(
      AccessScope scope, MlpeRepository repo, MonitoringRepository monitoring, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.monitoring = monitoring;
    this.clock = clock;
  }

  @GetMapping("/api/mlpe/plants")
  public List<MlpePlant> plants(@RequestParam(required = false) String businessId) {
    var ids = scope.visiblePlantIds(scope.current(), businessId);
    if (ids == null) throw ApiException.forbidden();
    return repo.plants(ids);
  }

  @GetMapping("/api/mlpe/plants/{plantId}/layout")
  public Layout layout(@PathVariable String plantId) {
    require(plantId);
    return repo.layout(plantId).orElseThrow(MlpeController::notFound);
  }

  /** 실시간 (MLPE-004·005): 오늘 마지막 계측의 출력과 오늘 실발전량 */
  @GetMapping("/api/mlpe/plants/{plantId}/realtime")
  public Realtime realtime(@PathVariable String plantId) {
    require(plantId);
    Instant now = clock.instant();
    Instant todayStart = startOfToday(now);
    var layout = repo.layout(plantId).orElseThrow(MlpeController::notFound);
    var latest = repo.latestPower(plantId, todayStart, now);
    var base = repo.meterBefore(plantId, todayStart);
    var first = repo.meterFirstIn(plantId, todayStart, now);
    var last = repo.meterBefore(plantId, now);
    var modules =
        layout.modules().stream()
            .map(m ->
                new ModulePower(
                    m.id(),
                    latest.powerW().getOrDefault(m.id(), 0.0),
                    energy(m.id(), base, first, last)))
            .toList();
    Instant measuredAt =
        latest.time() == null ? null : latest.time().plus(java.time.Duration.ofMinutes(5));
    return new Realtime(plantId, measuredAt, modules);
  }

  /** 이력 (MLPE-001·002): 모듈별 기간 실발전량 */
  @GetMapping("/api/mlpe/plants/{plantId}/history")
  public History history(
      @PathVariable String plantId,
      @RequestParam(required = false) String unit,
      @RequestParam(required = false) String date) {
    Plant plant = require(plantId);
    Instant now = clock.instant();
    Period period = period(plant, unit, date, now);
    var until = PeriodRules.periodUntil(period, now);
    var layout = repo.layout(plantId).orElseThrow(MlpeController::notFound);
    var base = repo.meterBefore(plantId, period.start());
    var first = repo.meterFirstIn(plantId, period.start(), until.until());
    var last = repo.meterBefore(plantId, until.until());
    var modules =
        layout.modules().stream()
            .map(m -> new ModuleEnergy(m.id(), energy(m.id(), base, first, last)))
            .toList();
    return new History(plantId, period.unit().code(), period.key(), until.inProgress(), modules);
  }

  /** 모듈 상세 추이 (MLPE-003·006): unit은 realtime, day, month, year */
  @GetMapping("/api/mlpe/plants/{plantId}/modules/{moduleId}/trend")
  public Trend trend(
      @PathVariable String plantId,
      @PathVariable String moduleId,
      @RequestParam(required = false) String unit,
      @RequestParam(required = false) String date) {
    Plant plant = require(plantId);
    Instant now = clock.instant();
    boolean realtime = "realtime".equals(unit);
    PeriodUnit periodUnit = realtime ? null : parseUnit(unit);
    var layout = repo.layout(plantId).orElseThrow(MlpeController::notFound);
    if (layout.modules().stream().noneMatch(m -> m.id().equals(moduleId)))
      throw new ApiException(HttpStatus.NOT_FOUND, "MODULE_NOT_FOUND", "모듈을 찾을 수 없습니다.");

    if (realtime) {
      Instant todayStart = startOfToday(now);
      var readings = repo.buckets(plantId, moduleId, null, todayStart, now);
      var base = repo.moduleMeterBefore(plantId, moduleId, todayStart);
      return new Trend(
          plantId,
          moduleId,
          unit,
          PeriodRules.periodKey(PeriodUnit.DAY, now),
          MlpeTrendCalculator.realtimePoints(readings, base));
    }
    Period period = period(plant, periodUnit.code(), date, now);
    Instant until = PeriodRules.periodUntil(period, now).until();
    Map<Instant, MlpeTrendCalculator.Bucket> buckets =
        repo.buckets(plantId, moduleId, periodUnit, period.start(), until).stream()
            .collect(Collectors.toMap(MlpeTrendCalculator.Bucket::start, Function.identity()));
    var base = repo.moduleMeterBefore(plantId, moduleId, period.start());
    return new Trend(
        plantId,
        moduleId,
        unit,
        period.key(),
        MlpeTrendCalculator.periodPoints(period, until, plant.installedOn(), buckets, base));
  }

  /** MLPE 구성이 없거나 없는 발전소면 404, 볼 수 없으면 403 */
  private Plant require(String plantId) {
    if (!repo.hasLayout(plantId)) throw notFound();
    scope.requirePlant(scope.current(), plantId);
    return monitoring.plant(plantId).orElseThrow(MlpeController::notFound);
  }

  private static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "MLPE_NOT_FOUND", "MLPE 발전소를 찾을 수 없습니다.");
  }

  private static PeriodUnit parseUnit(String unit) {
    PeriodUnit u = unit == null ? null : Coded.fromCode(PeriodUnit.class, unit);
    if (u == null) throw ApiException.period(PeriodCheck.INVALID);
    return u;
  }

  private static Period period(Plant plant, String unit, String date, Instant now) {
    Period period = PeriodRules.parsePeriod(parseUnit(unit), date);
    var check = PeriodRules.checkPeriod(period, plant.installedOn(), now);
    if (check != PeriodCheck.OK) throw ApiException.period(check);
    return period;
  }

  /** 기간 실발전량: 기간 전 마지막 값(없으면 기간 첫 값)과 기간 마지막 값의 차이. 기간에 계측이 없으면 0 */
  private static double energy(
      String moduleId,
      Map<String, Double> base,
      Map<String, Double> first,
      Map<String, Double> last) {
    Double end = last.get(moduleId);
    Double firstWh = first.get(moduleId);
    if (end == null || firstWh == null) return 0;
    return MlpeTrendCalculator.actualKwh(base.get(moduleId), firstWh, end);
  }

  private static Instant startOfToday(Instant now) {
    return now.atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
  }
}
