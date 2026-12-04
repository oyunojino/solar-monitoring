import type { OperationPoint } from "@/api/types";
import {
  formatClock,
  formatKvar,
  formatKw,
  formatPowerFactor,
} from "@/lib/format";

export type TrendMetric = {
  key: "active" | "reactive" | "pf";
  label: string;
  unit: string;
  value: (p: OperationPoint) => number | null;
  format: (v: number | null) => string;
  /** 역률은 0.90~1.00 고정 */
  range?: [number, number];
};

export const TREND_METRICS: TrendMetric[] = [
  {
    key: "active",
    label: "유효전력",
    unit: "kW",
    value: (p) => p.activeKw,
    format: (v) => formatKw(v),
  },
  {
    key: "reactive",
    label: "무효전력",
    unit: "kvar",
    value: (p) => p.reactiveKvar,
    format: (v) => formatKvar(v),
  },
  {
    key: "pf",
    label: "역률",
    unit: "",
    value: (p) => p.powerFactor,
    format: (v) => formatPowerFactor(v),
    range: [0.9, 1],
  },
];

const withUnit = (m: TrendMetric, v: number | null) =>
  `${m.format(v)}${m.unit ? ` ${m.unit}` : ""}`;

/** "범위 40.2 ~ 90.1 kW". 값이 없으면 "범위 없음" */
export function trendRange(
  m: TrendMetric,
  points: readonly OperationPoint[],
): string {
  const values = points.map(m.value).filter((v): v is number => v !== null);
  if (!values.length) return "범위 없음";
  return `범위 ${m.format(Math.min(...values))} ~ ${withUnit(m, Math.max(...values))}`;
}

/** 스크린리더 요약: "유효전력 최근 1시간: 10:55 76.8 kW에서 11:55 77.5 kW, 범위 …" */
export function trendSummary(
  m: TrendMetric,
  points: readonly OperationPoint[],
): string {
  if (!points.length) return `${m.label} 최근 1시간: 수신된 데이터가 없습니다.`;
  const first = points[0];
  const last = points[points.length - 1];
  return `${m.label} 최근 1시간: ${formatClock(first.at)} ${withUnit(m, m.value(first))}에서 ${formatClock(last.at)} ${withUnit(m, m.value(last))}, ${trendRange(m, points)}`;
}

/** "가로축 10:55 ~ 11:55" */
export const trendSpan = (points: readonly OperationPoint[]) =>
  points.length
    ? `가로축 ${formatClock(points[0].at)} ~ ${formatClock(points[points.length - 1].at)}`
    : "";
