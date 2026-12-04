/**
 * 발전소 모니터링 기간 규칙 (기능 정의서 PMON-001 ~ PMON-013).
 * 가짜 API가 이 함수로 응답을 계산한다. 백엔드에서는 같은 규칙과 테스트 케이스를 Java로 옮긴다.
 */
import { formatNumber } from "@/lib/format";

export type PeriodUnit = "day" | "month" | "year";
export const PERIOD_UNITS: readonly PeriodUnit[] = ["day", "month", "year"];
export const PERIOD_UNIT_LABEL: Record<PeriodUnit, string> = {
  day: "일간",
  month: "월간",
  year: "년간",
};

/** 가동률: 일사량 50W/m² 이상이면 발전 가능 시간 */
export const AVAILABILITY_IRRADIANCE_WM2 = 50;

export type Period = {
  unit: PeriodUnit;
  /** 일간 "2026-12-03", 월간 "2026-12", 년간 "2026" */
  key: string;
  start: Date;
  /** 기간 끝(포함하지 않음) */
  end: Date;
};

const pad = (n: number) => String(n).padStart(2, "0");
const KEY_PATTERN: Record<PeriodUnit, RegExp> = {
  day: /^(\d{4})-(\d{2})-(\d{2})$/,
  month: /^(\d{4})-(\d{2})$/,
  year: /^(\d{4})$/,
};

export const isPeriodUnit = (v: unknown): v is PeriodUnit =>
  PERIOD_UNITS.includes(v as PeriodUnit);

/** 날짜가 속한 기간의 키 */
export function periodKey(unit: PeriodUnit, d: Date): string {
  const y = String(d.getFullYear());
  if (unit === "year") return y;
  const m = `${y}-${pad(d.getMonth() + 1)}`;
  return unit === "month" ? m : `${m}-${pad(d.getDate())}`;
}

/** 키를 기간으로. 형식이 틀리거나 없는 날짜면 null */
export function parsePeriod(unit: PeriodUnit, key: string): Period | null {
  const m = KEY_PATTERN[unit].exec(key);
  if (!m) return null;
  const [y, mo = 1, d = 1] = m.slice(1).map(Number);
  const start = new Date(y, mo - 1, d);
  if (
    start.getFullYear() !== y ||
    start.getMonth() !== mo - 1 ||
    start.getDate() !== d
  ) {
    return null;
  }
  const end =
    unit === "day"
      ? new Date(y, mo - 1, d + 1)
      : unit === "month"
        ? new Date(y, mo, 1)
        : new Date(y + 1, 0, 1);
  return { unit, key, start, end };
}

export type PeriodCheck = "ok" | "invalid" | "before_install" | "future";

/** 조회할 수 있는 기간인지. 설치일 이전에 끝나거나 아직 시작하지 않은 기간은 안 된다. */
export function checkPeriod(
  period: Period | null,
  installedOn: Date,
  now: Date,
): PeriodCheck {
  if (!period) return "invalid";
  if (period.end <= installedOn) return "before_install";
  if (period.start > now) return "future";
  return "ok";
}

/** 집계 끝 시각. 진행 중인 기간은 조회 시점까지 */
export function periodUntil(
  period: Period,
  now: Date,
): { until: Date; inProgress: boolean } {
  return now < period.end
    ? { until: now, inProgress: true }
    : { until: period.end, inProgress: false };
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

function shift(d: Date, unit: "day" | "year"): Date {
  const r = new Date(d);
  if (unit === "day") r.setDate(r.getDate() - 1);
  else r.setFullYear(r.getFullYear() - 1);
  return r;
}

/**
 * 비교 기간 (PMON-005, PMON-012).
 * 일간은 전일, 월간은 전년 동월, 년간은 전년. 진행 중인 기간은 같은 길이(같은 시각)까지만 비교한다.
 */
export function comparisonPeriod(
  period: Period,
  until: Date,
): { start: Date; until: Date } {
  const by = period.unit === "day" ? "day" : "year";
  return { start: shift(period.start, by), until: shift(until, by) };
}

/** 증감률(%). 비교 값이 0 이하이거나 없으면 null */
export function changePercent(
  current: number,
  previous: number | null,
): number | null {
  if (previous === null || !(previous > 0)) return null;
  return ((current - previous) / previous) * 100;
}

/** "+6.3", "-2.1", "0.0", 없으면 "--" */
export function formatChange(percent: number | null): string {
  if (percent === null || !Number.isFinite(percent)) return "--";
  const text = formatNumber(Math.abs(percent), 1);
  if (text === "0.0") return text;
  return `${percent > 0 ? "+" : "-"}${text}`;
}

/** 증감 방향 글자. 색만으로 구분하지 않도록 화살표와 글자를 함께 쓴다. */
export function changeDirection(percent: number | null): string {
  if (percent === null) return "비교 데이터 없음";
  if (formatChange(percent) === "0.0") return "변동 없음";
  return percent > 0 ? "▲ 증가" : "▼ 감소";
}

/**
 * 일 평균의 대상 기간 (PMON-007). 진행 중인 기간은 전일까지.
 * 설치일 이후만 센다.
 */
export function averageRange(
  period: Period,
  installedOn: Date,
  now: Date,
): { start: Date; until: Date; days: number } {
  const start =
    installedOn > period.start ? startOfDay(installedOn) : period.start;
  const until = now < period.end ? startOfDay(now) : period.end;
  const days = Math.max(
    0,
    Math.round((until.getTime() - start.getTime()) / 86_400_000),
  );
  return { start, until, days };
}

/** 일 평균 발전량. 대상 일수가 0이면 null */
export const dailyAverage = (energyKwh: number, days: number) =>
  days > 0 ? energyKwh / days : null;

export type AvailabilitySlot = {
  irradianceWm2: number;
  running: boolean;
  commOk: boolean;
};
export type AvailabilityCount = { possible: number; running: number };

/** 5분 구간 하나를 가동률 집계에 더한다. 통신 두절 구간과 일사량 50W/m² 미만은 뺀다. */
export function addAvailabilitySlot(
  count: AvailabilityCount,
  slot: AvailabilitySlot,
): void {
  if (!slot.commOk || slot.irradianceWm2 < AVAILABILITY_IRRADIANCE_WM2) return;
  count.possible += 1;
  if (slot.running) count.running += 1;
}

/** 운전 시간 ÷ 발전 가능 시간 × 100. 발전 가능 시간이 없으면 null */
export const availabilityFromCount = ({
  possible,
  running,
}: AvailabilityCount) => (possible > 0 ? (running / possible) * 100 : null);

/**
 * 가동률(%) (PMON-013) = 운전 시간 ÷ 발전 가능 시간 × 100.
 * 발전 가능 시간은 일사량 50W/m² 이상인 시간이고, 통신 두절 구간은 양쪽에서 뺀다.
 */
export function availabilityPercent(
  slots: readonly AvailabilitySlot[],
): number | null {
  const count = { possible: 0, running: 0 };
  for (const slot of slots) addAvailabilitySlot(count, slot);
  return availabilityFromCount(count);
}

/** 이력 조회 기간 최대 일수(1년, 자체 설정 값) */
export const HISTORY_MAX_DAYS = 366;

export type DateRange = { from: Date; to: Date };

/**
 * 이력 조회 기간 (HIS-001). from, to는 YYYY-MM-DD이고 둘 다 포함한다.
 * 형식이 틀리거나 시작이 끝보다 늦으면 "invalid", 1년을 넘으면 "too_long"
 */
export function parseDateRange(
  from: string,
  to: string,
): DateRange | "invalid" | "too_long" {
  const start = parsePeriod("day", from);
  const end = parsePeriod("day", to);
  if (!start || !end || start.start > end.start) return "invalid";
  const days = Math.round(
    (end.end.getTime() - start.start.getTime()) / 86_400_000,
  );
  if (days > HISTORY_MAX_DAYS) return "too_long";
  return { from: start.start, to: end.end };
}
