import { describe, expect, it } from "vitest";
import type { OperationPoint } from "@/api/types";
import { TREND_METRICS, trendRange, trendSpan, trendSummary } from "./trend";

const p = (
  h: number,
  m: number,
  activeKw: number,
  reactiveKvar: number,
  powerFactor: number | null,
): OperationPoint => ({
  at: new Date(2026, 11, 3, h, m, 12).toISOString(),
  activeKw,
  reactiveKvar,
  powerFactor,
});
const points = [
  p(10, 55, 40.24, 1.8, 0.999),
  p(11, 0, 90.06, -2.5, 0.95),
  p(11, 55, 76.8, 2.46, 0.9994),
];
const [active, reactive, pf] = TREND_METRICS;

describe("최근 1시간 운전 추이 (CTL-007)", () => {
  it("범위: 단위별 소수 자리", () => {
    expect(trendRange(active, points)).toBe("범위 40.2 ~ 90.1 kW");
    expect(trendRange(reactive, points)).toBe("범위 -2.5 ~ 2.5 kvar");
    expect(trendRange(pf, points)).toBe("범위 0.950 ~ 0.999");
    expect(trendRange(pf, [p(12, 0, 0, 0, null)])).toBe("범위 없음");
  });

  it("스크린리더 요약과 가로축", () => {
    expect(trendSummary(active, points)).toBe(
      "유효전력 최근 1시간: 10:55 40.2 kW에서 11:55 76.8 kW, 범위 40.2 ~ 90.1 kW",
    );
    expect(trendSummary(active, [])).toBe(
      "유효전력 최근 1시간: 수신된 데이터가 없습니다.",
    );
    expect(trendSpan(points)).toBe("가로축 10:55 ~ 11:55");
  });
});
