import type { PeriodUnit } from "@/domain/monitoring/period";
import type {
  MlpeHistory,
  MlpeLayout,
  MlpeModule,
  MlpeRealtime,
  MlpeZone,
} from "@/api/types";
import {
  barRatio,
  formatModuleKwh,
  formatRatedPercent,
  lowModules,
  type ModuleValue,
  percentOfRated,
  topModule,
} from "@/domain/mlpe/rules";

export type MlpeTab = "realtime" | "history";

export type Tile = {
  module: MlpeModule;
  /** 판정에 쓴 원값: 실시간 W, 이력 kWh */
  value: number;
  /** 타일 글자: "92.4%" 또는 "1.75" */
  text: string;
  /** 막대 높이 0~1 */
  bar: number;
  low: boolean;
};

export type ZoneView = {
  zone: MlpeZone;
  /** 행·열 격자. 모듈이 없거나 스트링 필터로 가린 칸은 null */
  cells: (Tile | null)[][];
};

export type Summary = {
  moduleCount: number;
  zoneCount: number;
  /** 실시간: 오늘 발전량, 이력: 선택 기간 발전량(kWh) */
  totalKwh: number;
  /** 실시간만: 현재 출력(kW) */
  currentKw: number | null;
  top: { module: MlpeModule; value: number } | null;
  lowCount: number;
};

/** 탭에 맞는 모듈별 값: 실시간은 현재 출력(W), 이력은 기간 실발전량(kWh) */
export function moduleValues(
  layout: MlpeLayout,
  data: MlpeRealtime | MlpeHistory,
): ModuleValue[] {
  const byId = new Map(
    "measuredAt" in data
      ? data.modules.map((m) => [m.id, m.powerW] as const)
      : data.modules.map((m) => [m.id, m.energyKwh] as const),
  );
  return layout.modules.map((m) => ({
    id: m.id,
    zoneId: m.zoneId,
    value: byId.get(m.id) ?? 0,
  }));
}

/**
 * 구역별 타일. 저발전은 스트링 필터와 관계없이 구역 전체 평균으로 판정한다.
 * 실시간 막대는 정격 대비 %, 이력 막대는 보이는 모듈 중 최고 발전량 대비.
 */
export function zoneViews(
  layout: MlpeLayout,
  values: readonly ModuleValue[],
  tab: MlpeTab,
  stringNo: number,
): ZoneView[] {
  const low = lowModules(values);
  const value = new Map(values.map((v) => [v.id, v.value]));
  const visible = layout.modules.filter(
    (m) => !stringNo || m.stringNo === stringNo,
  );
  const maxVisible = Math.max(0, ...visible.map((m) => value.get(m.id) ?? 0));
  return layout.zones.map((zone) => {
    const cells: (Tile | null)[][] = Array.from({ length: zone.rows }, () =>
      Array<Tile | null>(zone.cols).fill(null),
    );
    for (const m of visible) {
      if (m.zoneId !== zone.id) continue;
      const v = value.get(m.id) ?? 0;
      const pct = percentOfRated(v, layout.ratedW);
      cells[m.row][m.col] = {
        module: m,
        value: v,
        text:
          tab === "realtime"
            ? `${formatRatedPercent(pct)}%`
            : formatModuleKwh(v),
        bar:
          tab === "realtime" ? Math.min(1, pct / 100) : barRatio(v, maxVisible),
        low: low.has(m.id),
      };
    }
    return { zone, cells };
  });
}

/** 요약 (MLPE-001, 004, 007). 스트링 필터와 관계없이 발전소 전체 */
export function summarize(
  layout: MlpeLayout,
  data: MlpeRealtime | MlpeHistory,
  values: readonly ModuleValue[],
): Summary {
  const realtime = "measuredAt" in data;
  const top = topModule(values);
  return {
    moduleCount: layout.modules.length,
    zoneCount: layout.zones.length,
    totalKwh: realtime
      ? data.modules.reduce((s, m) => s + m.todayKwh, 0)
      : data.modules.reduce((s, m) => s + m.energyKwh, 0),
    currentKw: realtime
      ? data.modules.reduce((s, m) => s + m.powerW, 0) / 1000
      : null,
    top: top
      ? {
          module: layout.modules.find((m) => m.id === top.id)!,
          value: top.value,
        }
      : null,
    lowCount: lowModules(values).size,
  };
}

/** 타일 이름(화면낭독기): "M07, 스트링 1, 38.0%, 출력 낮음" */
export const tileLabel = (t: Tile) =>
  [
    t.module.id,
    `스트링 ${t.module.stringNo}`,
    t.text,
    ...(t.low ? ["출력 낮음"] : []),
  ].join(", ");

/** 선택 기간: 일간 "2026.12.02", 월간 "2026.12", 년간 "2026년" */
export const periodText = (unit: PeriodUnit, key: string) =>
  unit === "year" ? `${key}년` : key.replaceAll("-", ".");
