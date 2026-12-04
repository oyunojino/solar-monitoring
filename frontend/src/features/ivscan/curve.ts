import type { IvPoint, StringInfo } from "@/api/types";
import { formatIvCurrent, formatVoltage } from "@/lib/format";

/** 한 번에 겹쳐 볼 수 있는 스트링 수 */
export const MAX_CURVES = 4;
/** 처음 고르는 스트링(스트링 1~3) */
export const DEFAULT_CURVES = 3;

/**
 * 곡선 자리. 색만으로 구분하지 않도록 선 모양과 범례 이름을 함께 쓴다.
 * 색 순서는 목업(bar → ok → wa)에 s4를 더한 것으로, 두 테마에서 색각 이상 검사를 통과한다.
 */
export const CURVE_SLOTS = [
  { color: "--bar", text: "text-bar", dash: "solid", dashLabel: "실선" },
  { color: "--ok", text: "text-ok", dash: [7, 4], dashLabel: "긴 점선" },
  { color: "--wa", text: "text-wa", dash: [2, 3], dashLabel: "짧은 점선" },
  { color: "--s4", text: "text-s4", dash: [8, 3, 2, 3], dashLabel: "1점 쇄선" },
] as const;

export type CurvePick = { no: string; slot: number };

/** 처음 보여 줄 곡선: 앞에서 DEFAULT_CURVES개 */
export const defaultPicks = (strings: readonly StringInfo[]): CurvePick[] =>
  strings.slice(0, DEFAULT_CURVES).map((s, slot) => ({ no: s.no, slot }));

/**
 * 체크를 바꾼다. 남은 곡선의 색·선 모양은 그대로 두고(색은 스트링을 따라간다),
 * 새 곡선은 비어 있는 가장 앞 자리를 쓴다. 이미 MAX_CURVES개면 더하지 않는다.
 */
export function togglePick(
  picks: readonly CurvePick[],
  no: string,
): CurvePick[] {
  if (picks.some((p) => p.no === no)) return picks.filter((p) => p.no !== no);
  if (picks.length >= MAX_CURVES) return [...picks];
  const used = new Set(picks.map((p) => p.slot));
  const slot = CURVE_SLOTS.findIndex((_, i) => !used.has(i));
  return [...picks, { no, slot }];
}

/** 단락전류: 0 V 지점의 전류 */
export const iscOf = (points: readonly IvPoint[]) => points[0]?.i ?? 0;
/** 개방전압: 마지막(전류 0) 지점의 전압 */
export const vocOf = (points: readonly IvPoint[]) => points.at(-1)?.v ?? 0;

/** 화면낭독기용 요약. 판정은 하지 않고 값만 읽어 준다. */
export function curveSummary(curves: readonly StringInfo[]): string {
  if (!curves.length) return "선택한 스트링이 없습니다.";
  const each = curves.map(
    (s) =>
      `${s.name}(${s.no}) 단락전류 ${formatIvCurrent(iscOf(s.points))} A, 개방전압 ${formatVoltage(vocOf(s.points))} V`,
  );
  return `전압-전류 곡선, ${each.join("; ")}`;
}

/** 축 범위: 전압은 50 V, 전류는 1 A 단위로 올림 */
export function axisMax(curves: readonly StringInfo[]): {
  v: number;
  i: number;
} {
  const v = Math.max(0, ...curves.map((s) => vocOf(s.points)));
  const i = Math.max(0, ...curves.map((s) => iscOf(s.points)));
  return {
    v: Math.max(50, Math.ceil(v / 50) * 50),
    i: Math.max(1, Math.ceil(i)),
  };
}

/** 전압 v에서의 전류(이웃한 두 포인트 사이 직선 보간). 곡선 범위 밖이면 null */
export function currentAt(
  points: readonly IvPoint[],
  v: number,
): number | null {
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    if (v >= a.v && v <= b.v)
      return b.v === a.v ? a.i : a.i + ((b.i - a.i) * (v - a.v)) / (b.v - a.v);
  }
  return null;
}
