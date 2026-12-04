import { describe, expect, it } from "vitest";
import type { StringInfo } from "@/api/types";
import {
  axisMax,
  currentAt,
  curveSummary,
  defaultPicks,
  MAX_CURVES,
  togglePick,
} from "./curve";

const str = (k: number, isc = 10.4, voc = 824): StringInfo => ({
  no: `S-${String(k).padStart(3, "0")}`,
  name: `스트링 ${k}`,
  points: [
    { v: 0, i: isc },
    { v: voc / 2, i: isc * 0.99 },
    { v: voc, i: 0 },
  ],
});
const strings = Array.from({ length: 12 }, (_, k) => str(k + 1));

describe("IV 곡선 선택 (IVS-008)", () => {
  it("처음에는 스트링 1~3", () => {
    expect(defaultPicks(strings)).toEqual([
      { no: "S-001", slot: 0 },
      { no: "S-002", slot: 1 },
      { no: "S-003", slot: 2 },
    ]);
  });

  it("빼도 남은 곡선의 자리는 그대로, 새 곡선은 빈 자리", () => {
    let picks = togglePick(defaultPicks(strings), "S-002");
    expect(picks).toEqual([
      { no: "S-001", slot: 0 },
      { no: "S-003", slot: 2 },
    ]);
    picks = togglePick(picks, "S-007");
    expect(picks.at(-1)).toEqual({ no: "S-007", slot: 1 });
  });

  it(`최대 ${MAX_CURVES}개`, () => {
    let picks = togglePick(defaultPicks(strings), "S-004");
    expect(picks).toHaveLength(4);
    picks = togglePick(picks, "S-005");
    expect(picks.map((p) => p.no)).toEqual([
      "S-001",
      "S-002",
      "S-003",
      "S-004",
    ]);
  });
});

describe("IV 곡선 요약·축", () => {
  it("단락전류와 개방전압을 단위 규칙대로 읽는다", () => {
    expect(curveSummary([str(1), str(2, 8.1, 818.6)])).toBe(
      "전압-전류 곡선, 스트링 1(S-001) 단락전류 10.40 A, 개방전압 824 V; 스트링 2(S-002) 단락전류 8.10 A, 개방전압 819 V",
    );
    expect(curveSummary([])).toBe("선택한 스트링이 없습니다.");
  });

  it("전압 50 V, 전류 1 A 단위로 올림", () => {
    expect(axisMax([str(1), str(2, 8.1, 818.6)])).toEqual({ v: 850, i: 11 });
    expect(axisMax([])).toEqual({ v: 50, i: 1 });
  });
});

describe("툴팁 전류 보간", () => {
  it("두 포인트 사이는 직선, 범위 밖은 null", () => {
    const pts = str(1, 10, 800).points;
    expect(currentAt(pts, 0)).toBe(10);
    expect(currentAt(pts, 200)).toBeCloseTo(9.95);
    expect(currentAt(pts, 800)).toBe(0);
    expect(currentAt(pts, 801)).toBeNull();
  });
});
