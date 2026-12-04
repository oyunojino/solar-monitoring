import type { HistoryBucket, InverterHistory, PlantHistory } from "@/api/types";
import {
  availabilityFromCount,
  averageRange,
  changePercent,
  checkPeriod,
  comparisonPeriod,
  dailyAverage,
  parsePeriod,
  type PeriodCheck,
  type PeriodUnit,
  periodUntil,
} from "@/domain/monitoring/period";
import { maxWithFirstTime } from "@/domain/monitoring/rules";
import { inverterName, type PlantSeed } from "./plants";
import {
  aggregateDay,
  cumulativeEnergy,
  type DayAggregate,
  nextDay,
  type PlantModel,
  plantModel,
} from "./sim";

const iso = (ms: number | null) =>
  ms === null ? null : new Date(ms).toISOString();

/** [start, untilMs) 사이 날짜별 집계 */
function daysBetween(
  model: PlantModel,
  start: Date,
  untilMs: number,
  nowMs: number,
) {
  const days: { day: Date; agg: DayAggregate }[] = [];
  for (let d = start; d.getTime() < untilMs; d = nextDay(d)) {
    days.push({ day: d, agg: aggregateDay(model, d, untilMs, nowMs) });
  }
  return days;
}

const sumEnergy = (days: readonly { agg: DayAggregate }[]) =>
  days.reduce((s, d) => s + d.agg.energyKwh, 0);

/** 막대 구간 시작 시각들: 일간 24시간, 월간 일수, 년간 12개월 */
export function bucketStarts(unit: PeriodUnit, start: Date, end: Date): Date[] {
  const starts: Date[] = [];
  for (let d = start; d < end;) {
    starts.push(d);
    d =
      unit === "day"
        ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1)
        : unit === "month"
          ? nextDay(d)
          : new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  return starts;
}

export type HistoryResult = PlantHistory | Exclude<PeriodCheck, "ok">;

/** 발전소 기간 조회 (PMON-002 ~ 013) */
export function plantHistory(
  seed: PlantSeed,
  unit: PeriodUnit,
  key: string,
  now: Date,
): HistoryResult {
  const model = plantModel(seed);
  const period = parsePeriod(unit, key);
  const check = checkPeriod(period, model.installedOn, now);
  if (check !== "ok") return check;
  const { start, end } = period!;
  const nowMs = now.getTime();
  const { until, inProgress } = periodUntil(period!, now);
  const untilMs = until.getTime();

  const days = daysBetween(model, start, untilMs, nowMs);
  const totalEnergyKwh = sumEnergy(days);

  // 막대: 구간별 발전량. 아직 오지 않았거나 설치 전이면 null
  const series: HistoryBucket[] = bucketStarts(unit, start, end).map(
    (bStart, i, all) => {
      const bEnd = all[i + 1] ?? end;
      const future =
        bStart.getTime() > untilMs ||
        (bStart.getTime() === untilMs && untilMs < end.getTime());
      const beforeInstall = bEnd <= model.installedOn;
      let energyKwh: number | null = null;
      if (!future && !beforeInstall) {
        energyKwh =
          unit === "day"
            ? days[0].agg.hourlyKwh[bStart.getHours()]
            : sumEnergy(days.filter((d) => d.day >= bStart && d.day < bEnd));
      }
      return {
        start: bStart.toISOString(),
        energyKwh,
        inProgress:
          inProgress && bStart.getTime() <= untilMs && untilMs < bEnd.getTime(),
      };
    },
  );

  const peak = maxWithFirstTime(
    series.flatMap((b) =>
      b.energyKwh === null
        ? []
        : [{ at: new Date(b.start), value: b.energyKwh }],
    ),
  );

  // 비교 기간. 설치 전 날짜가 들어가면 비교하지 않는다.
  const cmp = comparisonPeriod(period!, until);
  const previousEnergyKwh =
    cmp.start < model.installedOn
      ? null
      : sumEnergy(daysBetween(model, cmp.start, cmp.until.getTime(), nowMs));

  // 일 평균: 진행 중이면 전일까지
  let average: PlantHistory["dailyAverage"] = null;
  if (unit !== "day") {
    const range = averageRange(period!, model.installedOn, now);
    const energy = sumEnergy(
      days.filter((d) => d.day >= range.start && d.day < range.until),
    );
    average = { energyKwh: dailyAverage(energy, range.days), days: range.days };
  }

  const maxOutput = maxWithFirstTime(
    days.flatMap(({ agg }) =>
      agg.maxAtMs === null
        ? []
        : [{ at: new Date(agg.maxAtMs), value: agg.maxKw }],
    ),
  );

  const inverters: InverterHistory[] = model.inverters.map((inv, i) => {
    const count = { possible: 0, running: 0 };
    let energyKwh = 0;
    const maxes: { at: Date; value: number }[] = [];
    for (const { agg } of days) {
      const d = agg.inverters[i];
      energyKwh += d.energyKwh;
      count.possible += d.availability.possible;
      count.running += d.availability.running;
      if (d.maxAtMs !== null)
        maxes.push({ at: new Date(d.maxAtMs), value: d.maxKw });
    }
    const max = maxWithFirstTime(maxes);
    return {
      id: inv.id,
      name: inverterName(inv.n),
      energyKwh,
      maxOutput: { kw: max.value, at: iso(max.at?.getTime() ?? null) },
      availabilityPercent: availabilityFromCount(count),
    };
  });

  return {
    plant: {
      id: seed.id,
      name: seed.name,
      capacityKw: seed.capacityKw,
      installedOn: seed.installedOn,
    },
    unit,
    key,
    start: start.toISOString(),
    end: end.toISOString(),
    until: until.toISOString(),
    inProgress,
    totalEnergyKwh,
    comparison: {
      start: cmp.start.toISOString(),
      until: cmp.until.toISOString(),
      previousEnergyKwh,
      changePercent: changePercent(totalEnergyKwh, previousEnergyKwh),
    },
    peak: { energyKwh: peak.value, start: iso(peak.at?.getTime() ?? null) },
    dailyAverage: average,
    maxOutput: {
      kw: maxOutput.value,
      at: iso(maxOutput.at?.getTime() ?? null),
    },
    cumulativeEnergyKwh: cumulativeEnergy(model, untilMs, nowMs).reduce(
      (a, b) => a + b,
      0,
    ),
    series,
    inverters,
  };
}
