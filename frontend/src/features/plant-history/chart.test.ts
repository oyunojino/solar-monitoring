import { describe, expect, it } from "vitest";
import type { HistoryBucket, PlantHistory } from "@/api/types";
import { historyBars } from "./chart";

const iso = (y: number, m: number, d = 1, h = 0) =>
  new Date(y, m - 1, d, h).toISOString();

function history(
  unit: PlantHistory["unit"],
  series: HistoryBucket[],
  peakStart: string | null,
): PlantHistory {
  return {
    unit,
    series,
    peak: { energyKwh: peakStart ? 1 : 0, start: peakStart },
  } as PlantHistory;
}

describe("기간 막대 (PMON-009)", () => {
  it("일간: 06~19시, 모든 막대에 값, 최고 막대에 최고", () => {
    const series = Array.from({ length: 24 }, (_, h) => ({
      start: iso(2026, 12, 2, h),
      energyKwh: h >= 7 && h <= 16 ? (h === 12 ? 714.8 : 100) : 0,
      inProgress: false,
    }));
    const bars = historyBars(history("day", series, iso(2026, 12, 2, 12)));
    expect(bars.map((b) => b.label)).toEqual([
      "06시",
      "07시",
      "08시",
      "09시",
      "10시",
      "11시",
      "12시",
      "13시",
      "14시",
      "15시",
      "16시",
      "17시",
      "18시",
      "19시",
    ]);
    expect(bars[6].valueLabel).toBe("최고 714.8");
    expect(bars[1].valueLabel).toBe("100.0");
    expect(bars[0].valueLabel).toBe("0.0");
  });

  it("월간: 가로축 일, 최고 막대에만 값, 이후 날짜는 비움", () => {
    const series = Array.from({ length: 30 }, (_, i) => ({
      start: iso(2026, 11, i + 1),
      energyKwh: i < 20 ? (i === 13 ? 4126.4 : 2000) : null,
      inProgress: i === 19,
    }));
    const bars = historyBars(history("month", series, iso(2026, 11, 14)));
    expect(bars).toHaveLength(30);
    expect(bars[0].label).toBe("1");
    expect(
      bars.filter((b) => b.valueLabel).map((b) => [b.label, b.valueLabel]),
    ).toEqual([["14", "최고 4,126.4"]]);
    expect(bars[19].inProgress).toBe(true);
    expect(bars[25].kwh).toBeNull();
  });

  it("년간: 가로축 월, 설치 전 달은 값이 없다", () => {
    const series = Array.from({ length: 12 }, (_, i) => ({
      start: iso(2025, i + 1),
      energyKwh: i < 6 ? null : 50000 + i,
      inProgress: false,
    }));
    const bars = historyBars(history("year", series, iso(2025, 12)));
    expect(bars.map((b) => b.label)[0]).toBe("1월");
    expect(bars[0].valueLabel).toBe("");
    expect(bars[11].valueLabel).toBe("최고 50,011.0");
    expect(bars[6].valueLabel).toBe("50,006.0");
  });
});
