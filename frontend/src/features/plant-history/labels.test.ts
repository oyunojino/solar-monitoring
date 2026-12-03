import { describe, expect, it } from "vitest";
import type { PlantHistory } from "@/api/types";
import {
  averageNote,
  comparisonNote,
  comparisonTitle,
  comparisonValue,
  cumulativeNote,
  formatDateTime,
  peakNote,
  peakTitle,
  periodLabel,
} from "./labels";

const iso = (y: number, m: number, d = 1, h = 0, mi = 0) =>
  new Date(y, m - 1, d, h, mi).toISOString();

function history(over: Partial<PlantHistory>): PlantHistory {
  return {
    plant: {
      id: "p",
      name: "가람발전소",
      capacityKw: 100,
      installedOn: "2022-04-15",
    },
    unit: "day",
    key: "2026-12-02",
    start: iso(2026, 12, 2),
    end: iso(2026, 12, 3),
    until: iso(2026, 12, 3),
    inProgress: false,
    totalEnergyKwh: 4664.2,
    comparison: {
      start: "",
      until: "",
      previousEnergyKwh: 4388.6,
      changePercent: 6.28,
    },
    peak: { energyKwh: 714.8, start: iso(2026, 12, 2, 12) },
    dailyAverage: null,
    maxOutput: { kw: 731.6, at: iso(2026, 12, 2, 12, 25) },
    cumulativeEnergyKwh: 1825300,
    series: [],
    inverters: [],
    ...over,
  };
}

describe("요약 문구 (PMON-002 ~ 008, 012)", () => {
  it("일간", () => {
    const h = history({});
    expect(periodLabel(h)).toBe("2026.12.02");
    expect(comparisonTitle(h)).toBe("전일 대비");
    expect(comparisonValue(h)).toBe("+6.3");
    expect(comparisonNote(h)).toBe("▲ 증가 · 전일 4,388.6 kWh");
    expect(peakTitle(h)).toBe("최고 발전량 (시간대)");
    expect(peakNote(h)).toBe("12시");
    expect(formatDateTime(h.maxOutput.at)).toBe("2026.12.02 12:25");
    expect(cumulativeNote(h)).toBe("설치 이후 ~ 2026.12.02");
  });

  it("진행 중인 일간은 조회 시각까지, 전일 같은 시각과 비교", () => {
    const h = history({
      key: "2026-12-03",
      start: iso(2026, 12, 3),
      end: iso(2026, 12, 4),
      until: iso(2026, 12, 3, 10, 45),
      inProgress: true,
      comparison: {
        start: "",
        until: "",
        previousEnergyKwh: 3000,
        changePercent: -2.14,
      },
    });
    expect(periodLabel(h)).toBe("2026.12.03 10:45까지");
    expect(comparisonNote(h)).toBe("▼ 감소 · 전일 같은 시각 3,000.0 kWh");
    expect(cumulativeNote(h)).toBe("설치 이후 ~ 2026.12.03");
  });

  it("월간", () => {
    const h = history({
      unit: "month",
      key: "2026-11",
      start: iso(2026, 11),
      end: iso(2026, 12),
      until: iso(2026, 12),
      dailyAverage: { energyKwh: 2715.1, days: 30 },
      peak: { energyKwh: 4126.4, start: iso(2026, 11, 14) },
    });
    expect(periodLabel(h)).toBe("2026년 11월");
    expect(comparisonTitle(h)).toBe("전년 동월 대비");
    expect(comparisonNote(h)).toBe("▲ 증가 · 전년 동월 4,388.6 kWh");
    expect(averageNote(h)).toBe("30일 기준");
    expect(peakTitle(h)).toBe("최대 발전량 (일)");
    expect(peakNote(h)).toBe("11월 14일");
    expect(cumulativeNote(h)).toBe("설치 이후 ~ 2026.11.30");
  });

  it("진행 중인 년간, 비교 데이터가 없을 때", () => {
    const h = history({
      unit: "year",
      key: "2026",
      start: iso(2026, 1),
      end: iso(2027, 1),
      until: iso(2026, 12, 2, 9),
      inProgress: true,
      dailyAverage: { energyKwh: 3650.9, days: 335 },
      peak: { energyKwh: 141258.7, start: iso(2026, 5) },
      comparison: {
        start: "",
        until: "",
        previousEnergyKwh: null,
        changePercent: null,
      },
    });
    expect(periodLabel(h)).toBe("2026.01.01 ~ 12.02");
    expect(comparisonTitle(h)).toBe("전년 대비");
    expect(comparisonValue(h)).toBe("--");
    expect(comparisonNote(h)).toBe("비교 데이터 없음");
    expect(averageNote(h)).toBe("335일 (전일까지)");
    expect(peakTitle(h)).toBe("최대 발전량 (월)");
    expect(peakNote(h)).toBe("5월");
  });

  it("발전 기록이 없으면 발생 없음", () => {
    const h = history({
      peak: { energyKwh: 0, start: null },
      maxOutput: { kw: 0, at: null },
    });
    expect(peakNote(h)).toBe("발생 없음");
    expect(formatDateTime(h.maxOutput.at)).toBe("발생 없음");
  });
});
