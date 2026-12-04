import { describe, expect, it } from "vitest";
import type { MlpeHistory, MlpeLayout, MlpeRealtime } from "@/api/types";
import {
  moduleValues,
  periodText,
  summarize,
  tileLabel,
  zoneViews,
} from "./view";

// A구역 2×2(스트링 1, 2), B구역 1×3(빈 칸 하나, 스트링 3)
const layout: MlpeLayout = {
  plantId: "p",
  ratedW: 500,
  stringCount: 3,
  zones: [
    { id: "z1", name: "A구역", rows: 2, cols: 2 },
    { id: "z2", name: "B구역", rows: 1, cols: 3 },
  ],
  modules: [
    { id: "M01", no: 1, zoneId: "z1", row: 0, col: 0, stringNo: 1, order: 1 },
    { id: "M02", no: 2, zoneId: "z1", row: 0, col: 1, stringNo: 1, order: 2 },
    { id: "M03", no: 3, zoneId: "z1", row: 1, col: 0, stringNo: 2, order: 1 },
    { id: "M04", no: 4, zoneId: "z1", row: 1, col: 1, stringNo: 2, order: 2 },
    { id: "M05", no: 5, zoneId: "z2", row: 0, col: 0, stringNo: 3, order: 1 },
    { id: "M06", no: 6, zoneId: "z2", row: 0, col: 2, stringNo: 3, order: 2 },
  ],
};
const rt: MlpeRealtime = {
  plantId: "p",
  measuredAt: "2026-12-03T02:55:00.000Z",
  modules: [
    { id: "M01", powerW: 450, todayKwh: 1.2 },
    { id: "M02", powerW: 440, todayKwh: 1.1 },
    { id: "M03", powerW: 200, todayKwh: 0.5 },
    { id: "M04", powerW: 430, todayKwh: 1.15 },
    { id: "M05", powerW: 300, todayKwh: 0.8 },
    { id: "M06", powerW: 310, todayKwh: 0.81 },
  ],
};
const hist: MlpeHistory = {
  plantId: "p",
  unit: "day",
  key: "2026-12-02",
  inProgress: false,
  modules: rt.modules.map((m) => ({ id: m.id, energyKwh: m.todayKwh * 2 })),
};

describe("MLPE 구역별 타일 (MLPE-002, 005, 007)", () => {
  it("실시간: 정격 대비 %, 막대, 저발전(구역 평균 70% 미만), 빈 칸", () => {
    const [a, b] = zoneViews(layout, moduleValues(layout, rt), "realtime", 0);
    expect(a.cells[0][0]).toMatchObject({
      text: "90.0%",
      bar: 0.9,
      low: false,
    });
    // A 평균 380 → 기준 266, M03 200은 저발전
    expect(a.cells[1][0]).toMatchObject({ text: "40.0%", low: true });
    expect(b.cells[0][1]).toBeNull();
    expect(tileLabel(a.cells[1][0]!)).toBe("M03, 스트링 2, 40.0%, 출력 낮음");
  });

  it("이력: kWh, 막대는 보이는 모듈 중 최고 대비, 스트링 필터는 칸을 비운다", () => {
    const [a, b] = zoneViews(layout, moduleValues(layout, hist), "history", 2);
    expect(a.cells[0][0]).toBeNull();
    expect(a.cells[1][1]).toMatchObject({ text: "2.30", bar: 1 });
    expect(a.cells[1][0]).toMatchObject({ text: "1.00", low: true });
    expect(a.cells[1][0]!.bar).toBeCloseTo(1 / 2.3);
    expect(b.cells.flat().every((c) => c === null)).toBe(true);
  });
});

describe("MLPE 요약 (MLPE-001, 004, 007)", () => {
  it("실시간: 모듈·구역 수, 오늘 합계, 현재 출력, 최고, 저발전 수", () => {
    const s = summarize(layout, rt, moduleValues(layout, rt));
    expect(s).toMatchObject({ moduleCount: 6, zoneCount: 2, lowCount: 1 });
    expect(s.totalKwh).toBeCloseTo(5.56);
    expect(s.currentKw).toBeCloseTo(2.13);
    expect(s.top?.module.id).toBe("M01");
  });

  it("이력: 기간 합계, 현재 출력 없음. 발전이 없으면 최고 없음", () => {
    const s = summarize(layout, hist, moduleValues(layout, hist));
    expect(s.totalKwh).toBeCloseTo(11.12);
    expect(s.currentKw).toBeNull();
    const night = {
      ...rt,
      modules: rt.modules.map((m) => ({ ...m, powerW: 0 })),
    };
    const n = summarize(layout, night, moduleValues(layout, night));
    expect(n.top).toBeNull();
    expect(n.lowCount).toBe(0);
  });
});

describe("선택 기간 표시", () => {
  it("일간·월간·년간", () => {
    expect(periodText("day", "2026-12-02")).toBe("2026.12.02");
    expect(periodText("month", "2026-12")).toBe("2026.12");
    expect(periodText("year", "2026")).toBe("2026년");
  });
});
