package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.HistoryViews.Comparison;
import dev.solarmonitoring.api.monitoring.HistoryViews.DailyAverage;
import dev.solarmonitoring.api.monitoring.HistoryViews.HistoryBucket;
import dev.solarmonitoring.api.monitoring.HistoryViews.InverterHistory;
import dev.solarmonitoring.api.monitoring.HistoryViews.Peak;
import dev.solarmonitoring.api.monitoring.HistoryViews.PlantHistory;
import dev.solarmonitoring.api.monitoring.HistoryViews.PlantInfo;
import dev.solarmonitoring.api.monitoring.MonitoringData.Inverter;
import dev.solarmonitoring.api.monitoring.MonitoringData.Plant;
import dev.solarmonitoring.api.monitoring.MonitoringViews.MaxOutput;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.monitoring.MaxValue;
import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import dev.solarmonitoring.domain.monitoring.TimedValue;
import dev.solarmonitoring.domain.period.Period;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * 발전소 기간 조회 계산 (PMON-002~013). 프론트 가짜 API(mocks/data/history.ts)와 같은 방식이며 기간 판정은 {@link
 * PeriodRules}를 쓴다. 발전량은 0.1kWh 이상인 5분 구간만 더한 값이다.
 */
public final class HistoryCalculator {

  private HistoryCalculator() {}

  /** 날짜(한국 시간)별 최대출력. at은 구간 끝, 출력이 없으면 null */
  public record PlantDay(Instant at, double maxKw) {}

  /** 인버터 하루 통계 */
  public record InverterDay(
      String deviceId, double maxKw, Instant maxAt, int possibleSlots, int runningSlots) {}

  /**
   * 계산 입력. 발전량과 통계는 [period.start, until) 범위다.
   *
   * @param hourlyEnergy 시간(구간 시작 기준) → 발전소 발전량
   * @param inverterEnergy 인버터 → 발전량
   * @param previousEnergyKwh 비교 기간 발전량. 비교 기간에 설치 전 날짜가 있으면 null
   * @param averageEnergyKwh 일 평균 대상 기간 발전량. 일간이면 쓰지 않는다
   * @param cumulativeEnergyKwh 기간 끝(진행 중이면 조회 시각)까지 누적
   */
  public record Input(
      Plant plant,
      List<Inverter> inverters,
      Period period,
      Instant now,
      Map<Instant, Double> hourlyEnergy,
      Map<String, Double> inverterEnergy,
      Double previousEnergyKwh,
      List<PlantDay> plantDays,
      List<InverterDay> inverterDays,
      double cumulativeEnergyKwh) {}

  public static PlantHistory calculate(Input in) {
    Period period = in.period();
    var until = PeriodRules.periodUntil(period, in.now());
    Instant installed = in.plant().installedOn().atStartOfDay(Kst.ZONE).toInstant();

    double total = in.hourlyEnergy().values().stream().mapToDouble(Double::doubleValue).sum();

    // 막대: 일간은 시, 월간은 일, 년간은 월. 아직 오지 않았거나 설치 전이면 null
    List<Instant> starts = bucketStarts(period);
    List<HistoryBucket> series = new ArrayList<>();
    for (int i = 0; i < starts.size(); i++) {
      Instant bStart = starts.get(i);
      Instant bEnd = i + 1 < starts.size() ? starts.get(i + 1) : period.end();
      boolean future =
          bStart.isAfter(until.until())
              || (bStart.equals(until.until()) && until.until().isBefore(period.end()));
      boolean beforeInstall = !bEnd.isAfter(installed);
      Double energy =
          future || beforeInstall ? null : energyBetween(in.hourlyEnergy(), bStart, bEnd);
      boolean bucketInProgress =
          until.inProgress() && !bStart.isAfter(until.until()) && until.until().isBefore(bEnd);
      series.add(new HistoryBucket(bStart, energy, bucketInProgress));
    }
    MaxValue peak =
        MonitoringRules.maxWithFirstTime(
            series.stream()
                .filter(b -> b.energyKwh() != null)
                .map(b -> new TimedValue(b.start(), b.energyKwh()))
                .toList());

    var cmp = PeriodRules.comparisonPeriod(period, until.until());
    Double previous = in.previousEnergyKwh();

    DailyAverage average = null;
    if (period.unit() != PeriodUnit.DAY) {
      var range = PeriodRules.averageRange(period, in.plant().installedOn(), in.now());
      double energy = energyBetween(in.hourlyEnergy(), range.start(), range.until());
      average = new DailyAverage(PeriodRules.dailyAverage(energy, range.days()), range.days());
    }

    MaxValue maxOutput =
        MonitoringRules.maxWithFirstTime(
            in.plantDays().stream()
                .filter(d -> d.at() != null)
                .sorted(Comparator.comparing(PlantDay::at))
                .map(d -> new TimedValue(d.at(), d.maxKw()))
                .toList());

    List<InverterHistory> inverters =
        in.inverters().stream()
            .map(inv -> {
              var days =
                  in.inverterDays().stream().filter(d -> d.deviceId().equals(inv.id())).toList();
              MaxValue max =
                  MonitoringRules.maxWithFirstTime(
                      days.stream()
                          .filter(d -> d.maxAt() != null)
                          .map(d -> new TimedValue(d.maxAt(), d.maxKw()))
                          .toList());
              int possible = days.stream().mapToInt(InverterDay::possibleSlots).sum();
              int running = days.stream().mapToInt(InverterDay::runningSlots).sum();
              return new InverterHistory(
                  inv.id(),
                  inv.name(),
                  in.inverterEnergy().getOrDefault(inv.id(), 0.0),
                  new MaxOutput(max.value(), max.at()),
                  possible > 0 ? (double) running / possible * 100 : null);
            })
            .toList();

    var plant = in.plant();
    return new PlantHistory(
        new PlantInfo(plant.id(), plant.name(), plant.capacityKw(), plant.installedOn()),
        period.unit().code(),
        period.key(),
        period.start(),
        period.end(),
        until.until(),
        until.inProgress(),
        total,
        new Comparison(
            cmp.start(), cmp.until(), previous, PeriodRules.changePercent(total, previous)),
        new Peak(peak.value(), peak.at()),
        average,
        new MaxOutput(maxOutput.value(), maxOutput.at()),
        in.cumulativeEnergyKwh(),
        series,
        inverters);
  }

  /** 비교 기간에 설치 전 날짜가 있으면 비교하지 않는다. */
  public static boolean comparable(Plant plant, PeriodRules.Range cmp) {
    return !cmp.start().isBefore(plant.installedOn().atStartOfDay(Kst.ZONE).toInstant());
  }

  /** 막대 구간 시작 시각들: 일간 24시간, 월간 일수, 년간 12개월 */
  static List<Instant> bucketStarts(Period period) {
    List<Instant> starts = new ArrayList<>();
    ZonedDateTime end = period.end().atZone(Kst.ZONE);
    for (ZonedDateTime d = period.start().atZone(Kst.ZONE); d.isBefore(end); ) {
      starts.add(d.toInstant());
      d =
          switch (period.unit()) {
            case DAY -> d.plusHours(1);
            case MONTH -> d.plusDays(1);
            case YEAR -> d.plusMonths(1);
          };
    }
    return starts;
  }

  private static double energyBetween(Map<Instant, Double> hourly, Instant from, Instant until) {
    double sum = 0;
    for (var e : hourly.entrySet()) {
      if (!e.getKey().isBefore(from) && e.getKey().isBefore(until)) sum += e.getValue();
    }
    return sum;
  }
}
