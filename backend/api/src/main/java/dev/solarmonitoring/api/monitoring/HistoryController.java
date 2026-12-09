package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.monitoring.HistoryViews.PlantHistory;
import dev.solarmonitoring.api.monitoring.MonitoringData.Inverter;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.period.PeriodCheck;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 발전소 기간 조회 (PMON-001~013) */
@RestController
public class HistoryController {

  private final AccessScope scope;
  private final MonitoringRepository monitoring;
  private final HistoryRepository history;
  private final Clock clock;

  public HistoryController(
      AccessScope scope, MonitoringRepository monitoring, HistoryRepository history, Clock clock) {
    this.scope = scope;
    this.monitoring = monitoring;
    this.history = history;
    this.clock = clock;
  }

  @GetMapping("/api/plants/{plantId}/history")
  public PlantHistory history(
      @PathVariable String plantId,
      @RequestParam(required = false) String unit,
      @RequestParam(required = false) String date) {
    scope.requirePlant(scope.current(), plantId);
    Instant now = clock.instant();
    var plant = monitoring.plant(plantId).orElseThrow(ApiException::plantNotFound);
    PeriodUnit periodUnit = unit == null ? null : Coded.fromCode(PeriodUnit.class, unit);
    if (periodUnit == null) throw periodError(PeriodCheck.INVALID);
    var period = PeriodRules.parsePeriod(periodUnit, date);
    var check = PeriodRules.checkPeriod(period, plant.installedOn(), now);
    if (check != PeriodCheck.OK) throw periodError(check);

    Instant until = PeriodRules.periodUntil(period, now).until();
    List<Inverter> inverters =
        monitoring.inverters(List.of(plantId)).getOrDefault(plantId, List.of());
    var cmp = PeriodRules.comparisonPeriod(period, until);
    Double previous =
        HistoryCalculator.comparable(plant, cmp)
            ? history.energy(plantId, cmp.start(), cmp.until())
            : null;
    var stats = history.dayStats(plantId, period.start(), until);
    return HistoryCalculator.calculate(
        new HistoryCalculator.Input(
            plant,
            inverters,
            period,
            now,
            history.hourlyEnergy(plantId, period.start(), until),
            history.inverterEnergy(plantId, period.start(), until),
            previous,
            stats.plant(),
            stats.inverters(),
            history.cumulativeEnergy(inverters.stream().map(Inverter::id).toList(), until)));
  }

  private static ApiException periodError(PeriodCheck check) {
    return switch (check) {
      case BEFORE_INSTALL ->
          new ApiException(HttpStatus.BAD_REQUEST, "BEFORE_INSTALL", "설치일 이전 기간은 조회할 수 없습니다.");
      case FUTURE ->
          new ApiException(HttpStatus.BAD_REQUEST, "FUTURE_PERIOD", "아직 오지 않은 기간은 조회할 수 없습니다.");
      default -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PERIOD", "조회 조건이 올바르지 않습니다.");
    };
  }
}
