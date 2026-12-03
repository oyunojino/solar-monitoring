import type { PlantHistory } from "@/api/types";
import { changeDirection, formatChange } from "@/domain/monitoring/period";
import { formatClock, formatKwh } from "@/lib/format";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026.12.02" */
export const formatDate = (d: Date) =>
  `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;

/** "2026.12.02 12:25", 없으면 "발생 없음" */
export const formatDateTime = (iso: string | null) =>
  iso ? `${formatDate(new Date(iso))} ${formatClock(iso)}` : "발생 없음";

/** 기간 끝 날짜(포함). 진행 중이면 오늘 */
export function lastDate(h: PlantHistory): Date {
  if (h.inProgress) return new Date(h.until);
  const end = new Date(h.end);
  return new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
}

/** 선택 기간 이름: "2026.12.03", "2026년 11월", "2026년" (진행 중이면 조회 시각까지) */
export function periodLabel(h: PlantHistory): string {
  const start = new Date(h.start);
  const until = new Date(h.until);
  if (h.unit === "day") {
    return h.inProgress
      ? `${formatDate(start)} ${formatClock(until)}까지`
      : formatDate(start);
  }
  if (h.unit === "month") {
    const name = `${start.getFullYear()}년 ${start.getMonth() + 1}월`;
    return h.inProgress
      ? `${name} (${until.getDate()}일 ${formatClock(until)}까지)`
      : name;
  }
  return h.inProgress
    ? `${formatDate(start)} ~ ${pad(until.getMonth() + 1)}.${pad(until.getDate())}`
    : `${start.getFullYear()}년`;
}

const COMPARISON_NAME = {
  day: "전일",
  month: "전년 동월",
  year: "전년",
} as const;

export const comparisonTitle = (h: PlantHistory) =>
  `${COMPARISON_NAME[h.unit]} 대비`;

/** "▲ 증가 · 전일 4,388.6 kWh". 진행 중이면 "같은 시각"·"같은 기간"까지 비교했음을 밝힌다. */
export function comparisonNote(h: PlantHistory): string {
  const { previousEnergyKwh, changePercent } = h.comparison;
  if (previousEnergyKwh === null) return "비교 데이터 없음";
  const name = h.inProgress
    ? h.unit === "day"
      ? "전일 같은 시각"
      : `${COMPARISON_NAME[h.unit]} 같은 기간`
    : COMPARISON_NAME[h.unit];
  return `${changeDirection(changePercent)} · ${name} ${formatKwh(previousEnergyKwh)} kWh`;
}

export const comparisonValue = (h: PlantHistory) =>
  formatChange(h.comparison.changePercent);

const PEAK_TITLE = {
  day: "최고 발전량 (시간대)",
  month: "최대 발전량 (일)",
  year: "최대 발전량 (월)",
} as const;

export const peakTitle = (h: PlantHistory) => PEAK_TITLE[h.unit];

/** "12시", "11월 14일", "5월". 발전량이 없으면 "발생 없음" */
export function peakNote(h: PlantHistory): string {
  if (!h.peak.start || h.peak.energyKwh <= 0) return "발생 없음";
  const d = new Date(h.peak.start);
  if (h.unit === "day") return `${d.getHours()}시`;
  if (h.unit === "month") return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${d.getMonth() + 1}월`;
}

/** "30일 기준", 진행 중이면 "2일 (전일까지)" */
export function averageNote(h: PlantHistory): string {
  const days = h.dailyAverage?.days ?? 0;
  return h.inProgress ? `${days}일 (전일까지)` : `${days}일 기준`;
}

export const cumulativeNote = (h: PlantHistory) =>
  `설치 이후 ~ ${formatDate(lastDate(h))}`;
