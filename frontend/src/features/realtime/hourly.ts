import { formatKwh } from "@/lib/format";

export type HourBar = {
  hour: number;
  /** 아직 오지 않은 시간이면 null */
  kwh: number | null;
  /** 조회 시점이 속한(진행 중인) 시간 */
  inProgress: boolean;
};

/** 기본으로 보여 주는 시간대(일출~일몰) */
export const DEFAULT_HOURS = { from: 6, to: 19 } as const;

/**
 * 시간대별 발전량 막대 (MON-015). 기본 06~19시, 그 밖의 시간에 발전량이 있으면 넓힌다.
 * 조회 시점 이후 시간은 값이 없고, 조회 시점이 속한 시간은 진행 중이다.
 */
export function hourBars(hourlyKwh: readonly number[], asOf: Date): HourBar[] {
  const withEnergy = hourlyKwh.flatMap((v, h) => (v > 0 ? [h] : []));
  const from = Math.min(DEFAULT_HOURS.from, ...withEnergy);
  const to = Math.max(DEFAULT_HOURS.to, ...withEnergy);
  const now = asOf.getHours();
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const hour = from + i;
    return {
      hour,
      kwh: hour > now ? null : (hourlyKwh[hour] ?? 0),
      inProgress: hour === now,
    };
  });
}

export const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}시`;

/** 스크린리더용 요약. 값이 있는 시간만 읽는다. */
export function hourlySummary(bars: readonly HourBar[]): string {
  const parts = bars
    .filter((b) => b.kwh !== null && (b.kwh > 0 || b.inProgress))
    .map(
      (b) =>
        `${hourLabel(b.hour)} ${formatKwh(b.kwh)}${b.inProgress ? "(진행 중)" : ""}`,
    );
  return parts.length
    ? `시간대별 발전량(kWh): ${parts.join(", ")}`
    : "시간대별 발전량: 아직 발전량이 없습니다.";
}
