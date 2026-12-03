import { describe, expect, it } from "vitest";
import type { PlantListItem } from "@/api/types";
import {
  clampDate,
  convertDate,
  monthOptions,
  resolveConditions,
  yearOptions,
} from "./conditions";

const NOW = new Date(2026, 11, 3, 10, 45);
const INSTALLED = new Date(2025, 6, 1);
const PLANTS: PlantListItem[] = [
  { id: "p-a", name: "가람발전소", capacityKw: 100, installedOn: "2025-07-01" },
  { id: "p-b", name: "나무발전소", capacityKw: 200, installedOn: "2022-04-15" },
];

describe("조회 조건 기본값 (PMON-001)", () => {
  it("주소에 조건이 없으면 첫 발전소, 일간, 오늘", () => {
    expect(
      resolveConditions(PLANTS, { plant: null, unit: null, date: null }, NOW),
    ).toEqual({
      plantId: "p-a",
      unit: "day",
      date: "2026-12-03",
    });
  });

  it("월간은 이번 달, 년간은 올해", () => {
    expect(
      resolveConditions(
        PLANTS,
        { plant: "p-b", unit: "month", date: null },
        NOW,
      )!.date,
    ).toBe("2026-12");
    expect(
      resolveConditions(PLANTS, { plant: "p-b", unit: "year", date: "x" }, NOW)!
        .date,
    ).toBe("2026");
  });

  it("잘못된 단위는 일간, 볼 수 없는 발전소는 첫 발전소", () => {
    expect(
      resolveConditions(
        PLANTS,
        { plant: "p-z", unit: "week", date: "2026-12-01" },
        NOW,
      ),
    ).toEqual({
      plantId: "p-a",
      unit: "day",
      date: "2026-12-01",
    });
    expect(
      resolveConditions([], { plant: null, unit: null, date: null }, NOW),
    ).toBeNull();
  });
});

describe("조회 날짜 범위", () => {
  it("미래면 오늘, 설치일 이전이면 설치일이 속한 기간", () => {
    expect(clampDate("day", "2026-12-04", INSTALLED, NOW)).toBe("2026-12-03");
    expect(clampDate("day", "2025-06-30", INSTALLED, NOW)).toBe("2025-07-01");
    expect(clampDate("month", "2025-03", INSTALLED, NOW)).toBe("2025-07");
    expect(clampDate("year", "2024", INSTALLED, NOW)).toBe("2025");
    expect(clampDate("month", "2025-07", INSTALLED, NOW)).toBe("2025-07");
  });

  it("단위를 바꾸면 날짜를 옮긴다", () => {
    expect(convertDate("day", "2026-12-03", "month", INSTALLED, NOW)).toBe(
      "2026-12",
    );
    expect(convertDate("month", "2026-12", "day", INSTALLED, NOW)).toBe(
      "2026-12-03",
    );
    expect(convertDate("month", "2026-03", "day", INSTALLED, NOW)).toBe(
      "2026-03-01",
    );
    expect(convertDate("year", "2025", "month", INSTALLED, NOW)).toBe(
      "2025-07",
    );
    expect(convertDate("day", "2025-09-14", "year", INSTALLED, NOW)).toBe(
      "2025",
    );
  });

  it("연도와 월 선택지는 설치일부터 오늘까지", () => {
    expect(yearOptions(INSTALLED, NOW)).toEqual([2026, 2025]);
    expect(monthOptions(2025, INSTALLED, NOW)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(monthOptions(2026, INSTALLED, NOW)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(monthOptions(2026, INSTALLED, new Date(2026, 2, 5))).toEqual([
      1, 2, 3,
    ]);
  });
});
