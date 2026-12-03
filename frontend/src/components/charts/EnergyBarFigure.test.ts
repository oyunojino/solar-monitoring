import { describe, expect, it } from "vitest";
import { chartSummary } from "./EnergyBarFigure";
import type { ChartBar } from "./types";

const bar = (
  label: string,
  kwh: number | null,
  inProgress = false,
): ChartBar => ({
  key: label,
  label,
  kwh,
  inProgress,
  valueLabel: "",
});

describe("차트 요약", () => {
  it("값이 있는 막대만, 소수 첫째 자리 kWh", () => {
    expect(
      chartSummary("시간대별 발전량", [
        bar("06시", 0),
        bar("07시", 62.44),
        bar("08시", 318.6),
        bar("10시", 1502, true),
        bar("11시", null),
      ]),
    ).toBe(
      "시간대별 발전량(kWh): 07시 62.4, 08시 318.6, 10시 1,502.0(진행 중)",
    );
  });

  it("값이 없으면 알린다", () => {
    expect(chartSummary("일별 발전량", [bar("1", null)])).toBe(
      "일별 발전량: 아직 발전량이 없습니다.",
    );
  });
});
