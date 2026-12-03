import type { PlantListItem } from "@/api/types";
import {
  isPeriodUnit,
  parsePeriod,
  periodKey,
  type PeriodUnit,
} from "@/domain/monitoring/period";
import { resolvePlant } from "@/features/plant";

/** 조회 조건 (PMON-001) */
export type HistoryConditions = {
  plantId: string;
  unit: PeriodUnit;
  /** 일간 "2026-12-03", 월간 "2026-12", 년간 "2026" */
  date: string;
};

export const parseInstalledOn = (installedOn: string) => {
  const [y, m, d] = installedOn.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/**
 * 조회할 수 있는 날짜로 맞춘다. 형식이 틀리거나 미래면 기본값(오늘·이번 달·올해),
 * 설치일 이전이면 설치일이 속한 기간.
 */
export function clampDate(
  unit: PeriodUnit,
  date: string | null,
  installedOn: Date,
  now: Date,
): string {
  const period = date ? parsePeriod(unit, date) : null;
  if (!period || period.start > now) return periodKey(unit, now);
  if (period.end <= installedOn) return periodKey(unit, installedOn);
  return period.key;
}

/** 조회 단위를 바꿀 때 날짜를 옮긴다. 오늘이 든 기간이면 오늘, 아니면 그 기간의 첫날 기준 */
export function convertDate(
  from: PeriodUnit,
  date: string,
  to: PeriodUnit,
  installedOn: Date,
  now: Date,
): string {
  const period = parsePeriod(from, date);
  const base =
    !period || (period.start <= now && now < period.end)
      ? now
      : period.start < installedOn
        ? installedOn
        : period.start;
  return clampDate(to, periodKey(to, base), installedOn, now);
}

/** 주소의 조건을 실제 조회 조건으로. 발전소 목록이 비어 있으면 null */
export function resolveConditions(
  plants: readonly PlantListItem[],
  params: { plant: string | null; unit: string | null; date: string | null },
  now: Date,
): HistoryConditions | null {
  const plant = resolvePlant(plants, params.plant);
  if (!plant) return null;
  const unit = isPeriodUnit(params.unit) ? params.unit : "day";
  return {
    plantId: plant.id,
    unit,
    date: clampDate(
      unit,
      params.date,
      parseInstalledOn(plant.installedOn),
      now,
    ),
  };
}

export const conditionsQuery = (c: HistoryConditions) =>
  `plant=${encodeURIComponent(c.plantId)}&unit=${c.unit}&date=${c.date}`;

/** 연도 선택지: 설치한 해부터 올해까지, 최근 해가 위 */
export function yearOptions(installedOn: Date, now: Date): number[] {
  const years: number[] = [];
  for (let y = now.getFullYear(); y >= installedOn.getFullYear(); y--)
    years.push(y);
  return years;
}

/** 월 선택지(1~12): 설치 월 이전과 이번 달 이후는 뺀다. */
export function monthOptions(
  year: number,
  installedOn: Date,
  now: Date,
): number[] {
  const months: number[] = [];
  for (let m = 1; m <= 12; m++) {
    const start = new Date(year, m - 1, 1);
    const end = new Date(year, m, 1);
    if (end > installedOn && start <= now) months.push(m);
  }
  return months;
}
