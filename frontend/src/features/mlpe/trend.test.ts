import { describe, expect, it } from "vitest";
import type { MlpeTrend } from "@/api/types";
import {
  metricCaption,
  metricSummary,
  metricTotal,
  pointLabel,
  TREND_METRICS,
  trendSpan,
} from "./trend";

const at = (h: number, m = 0, d = 3, mo = 11) =>
  new Date(2026, mo, d, h, m).toISOString();
const rt: MlpeTrend = {
  plantId: "p",
  moduleId: "M03",
  unit: "realtime",
  key: "2026-12-03",
  points: [
    { start: at(9, 0), actualKwh: 0.031, energyKwh: 0.03, maxW: 372.4 },
    { start: at(9, 5), actualKwh: 0.035, energyKwh: 0.034, maxW: 420.6 },
  ],
};
const [actual, , maxW] = TREND_METRICS;

describe("모듈 계측 상세 추이 (MLPE-003, 006)", () => {
  it("세 가지 지표와 단위", () => {
    expect(TREND_METRICS.map((m) => `${m.label}(${m.unit})`)).toEqual([
      "실발전량(kWh)",
      "발전량(kWh)",
      "최대출력량(W)",
    ]);
  });

  it("가로축: 실시간은 계측 시각, 일·월·년은 시·일·월", () => {
    expect(pointLabel(rt.points[0], "realtime")).toBe("09:05");
    expect(pointLabel({ ...rt.points[0], start: at(9) }, "day")).toBe("09시");
    expect(pointLabel({ ...rt.points[0], start: at(0, 0, 2) }, "month")).toBe(
      "2일",
    );
    expect(pointLabel({ ...rt.points[0], start: at(0, 0, 1, 0) }, "year")).toBe(
      "1월",
    );
  });

  it("kWh는 합계, W는 최고. 값이 없으면 --", () => {
    expect(metricTotal(rt.points, actual)).toBeCloseTo(0.066);
    expect(metricCaption(rt.points, actual)).toBe("합계 0.07 kWh");
    expect(metricCaption(rt.points, maxW)).toBe("최고 421 W");
    const empty = [
      { start: at(9), actualKwh: null, energyKwh: null, maxW: null },
    ];
    expect(metricCaption(empty, actual)).toBe("합계 -- kWh");
  });

  it("요약과 구간 설명", () => {
    expect(metricSummary(rt, maxW)).toBe(
      "M03 최대출력량(W) 최고 421 W, 가장 큰 구간 09:10 421",
    );
    expect(trendSpan(rt)).toBe("오늘 00:00 ~ 09:10 · 5분 간격");
    expect(trendSpan({ ...rt, unit: "month", key: "2026-11" })).toBe(
      "2026.11 · 일별",
    );
  });
});
