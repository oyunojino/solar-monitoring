import type { PlantHistory } from "@/api/types";
import type { ChartBar } from "@/components/charts";
import { DEFAULT_HOURS, hourLabel } from "@/features/realtime/hourly";
import { formatKwh } from "@/lib/format";

export const CHART_TITLE = {
  day: "시간대별 발전량",
  month: "일별 발전량",
  year: "월별 발전량",
} as const;

export const CHART_AXIS = { day: "시간", month: "일", year: "월" } as const;

/**
 * 기간 막대 (PMON-009). 가로축은 일간 시간, 월간 일, 년간 월.
 * 일간은 06~19시를 기본으로, 그 밖의 시간에 발전량이 있으면 넓힌다.
 * 막대 위 값: 일간·년간은 모든 막대, 월간은 최고 막대만. 최고 막대에는 "최고"를 붙인다.
 */
export function historyBars(h: PlantHistory): ChartBar[] {
  const peakStart = h.peak.energyKwh > 0 ? h.peak.start : null;
  let buckets = h.series.map((b, i) => ({ ...b, index: i }));
  if (h.unit === "day") {
    const withEnergy = buckets
      .filter((b) => (b.energyKwh ?? 0) > 0)
      .map((b) => b.index);
    const from = Math.min(DEFAULT_HOURS.from, ...withEnergy);
    const to = Math.max(DEFAULT_HOURS.to, ...withEnergy);
    buckets = buckets.filter((b) => b.index >= from && b.index <= to);
  }
  return buckets.map((b) => {
    const d = new Date(b.start);
    const peak = b.start === peakStart;
    const showValue = b.energyKwh !== null && (h.unit !== "month" || peak);
    return {
      key: b.start,
      label:
        h.unit === "day"
          ? hourLabel(d.getHours())
          : h.unit === "month"
            ? String(d.getDate())
            : `${d.getMonth() + 1}월`,
      kwh: b.energyKwh,
      inProgress: b.inProgress,
      valueLabel: showValue
        ? `${peak ? "최고 " : ""}${formatKwh(b.energyKwh)}`
        : "",
    };
  });
}
