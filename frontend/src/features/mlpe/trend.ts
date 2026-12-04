import type { MlpeTrend, MlpeTrendPoint } from "@/api/types";
import { formatModuleKwh, formatModuleW } from "@/domain/mlpe/rules";
import { periodText } from "./view";

export type TrendMetric = {
  key: "actualKwh" | "energyKwh" | "maxW";
  label: string;
  unit: string;
  format: (v: number | null) => string;
  /** 요약에서 읽는 값: kWh는 합계, W는 최고 */
  total: "sum" | "max";
  note: string;
};

/** 모듈 계측 상세 추이 세 가지 (MLPE-003, 006). 그래프마다 축 하나 */
export const TREND_METRICS: readonly TrendMetric[] = [
  {
    key: "actualKwh",
    label: "실발전량",
    unit: "kWh",
    format: formatModuleKwh,
    total: "sum",
    note: "누적 전력량의 구간 차이",
  },
  {
    key: "energyKwh",
    label: "발전량",
    unit: "kWh",
    format: formatModuleKwh,
    total: "sum",
    note: "출력의 시간 적분",
  },
  {
    key: "maxW",
    label: "최대출력량",
    unit: "W",
    format: formatModuleW,
    total: "max",
    note: "구간 최대 출력",
  },
];

/** 계측 간격 표시 */
const INTERVAL_MIN_LABEL = "5분 간격";

const pad = (n: number) => String(n).padStart(2, "0");

/** 가로축 이름: 실시간은 계측 시각(구간 끝) "09:05", 일간 "09시", 월간 "2일", 년간 "1월" */
export function pointLabel(p: MlpeTrendPoint, unit: MlpeTrend["unit"]): string {
  const d = new Date(p.start);
  if (unit === "realtime") {
    const end = new Date(d.getTime() + 5 * 60_000);
    return `${pad(end.getHours())}:${pad(end.getMinutes())}`;
  }
  if (unit === "day") return `${pad(d.getHours())}시`;
  if (unit === "month") return `${d.getDate()}일`;
  return `${d.getMonth() + 1}월`;
}

/** 값이 있는 구간 */
const withValue = (points: readonly MlpeTrendPoint[], m: TrendMetric) =>
  points.filter((p) => p[m.key] !== null);

/** 합계 또는 최고. 값이 하나도 없으면 null */
export function metricTotal(
  points: readonly MlpeTrendPoint[],
  m: TrendMetric,
): number | null {
  const vs = withValue(points, m).map((p) => p[m.key]!);
  if (!vs.length) return null;
  return m.total === "sum" ? vs.reduce((s, v) => s + v, 0) : Math.max(...vs);
}

/** 그래프 위 보조 글: "합계 1.75 kWh" / "최고 512 W" */
export function metricCaption(
  points: readonly MlpeTrendPoint[],
  m: TrendMetric,
): string {
  return `${m.total === "sum" ? "합계" : "최고"} ${m.format(metricTotal(points, m))} ${m.unit}`;
}

/** 화면낭독기 요약: 합계(또는 최고)와 가장 큰 구간 */
export function metricSummary(trend: MlpeTrend, m: TrendMetric): string {
  const pts = withValue(trend.points, m);
  if (!pts.length) return `${trend.moduleId} ${m.label}: 값이 없습니다.`;
  const peak = pts.reduce((a, b) => (b[m.key]! > a[m.key]! ? b : a));
  return `${trend.moduleId} ${m.label}(${m.unit}) ${metricCaption(trend.points, m)}, 가장 큰 구간 ${pointLabel(peak, trend.unit)} ${m.format(peak[m.key])}`;
}

/** 패널 보조 글: "오늘 00:00 ~ 11:55 · 5분 간격" / "2026.12.02 · 시간별" */
export function trendSpan(trend: MlpeTrend): string {
  if (trend.unit === "realtime") {
    const last = trend.points.at(-1);
    return last
      ? `오늘 00:00 ~ ${pointLabel(last, "realtime")} · ${INTERVAL_MIN_LABEL}`
      : "오늘 계측 없음";
  }
  const by = { day: "시간별", month: "일별", year: "월별" }[trend.unit];
  return `${periodText(trend.unit, trend.key)} · ${by}`;
}
