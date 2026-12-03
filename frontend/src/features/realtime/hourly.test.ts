import { describe, expect, it } from "vitest";
import { hourBars, hourlySummary } from "./hourly";

const hourly = (values: Record<number, number>) =>
  Array.from({ length: 24 }, (_, h) => values[h] ?? 0);

describe("시간대별 발전량 막대 (MON-015)", () => {
  it("06~19시를 보여 주고, 조회 시점 이후는 값이 없고, 현재 시간은 진행 중", () => {
    const bars = hourBars(
      hourly({ 7: 62.4, 8: 318.6, 9: 561.8, 10: 502 }),
      new Date(2026, 11, 3, 10, 45),
    );
    expect(bars.map((b) => b.hour)).toEqual([
      6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ]);
    expect(bars[0]).toEqual({ hour: 6, kwh: 0, inProgress: false });
    expect(bars[4]).toEqual({ hour: 10, kwh: 502, inProgress: true });
    expect(bars[5]).toEqual({ hour: 11, kwh: null, inProgress: false });
  });

  it("그 밖의 시간에 발전량이 있으면 범위를 넓힌다", () => {
    const bars = hourBars(
      hourly({ 5: 0.4, 20: 0.2 }),
      new Date(2026, 6, 1, 21, 0),
    );
    expect(bars[0].hour).toBe(5);
    expect(bars.at(-1)!.hour).toBe(20);
    expect(bars.some((b) => b.inProgress)).toBe(false);
  });

  it("요약은 값이 있는 시간만, 소수 첫째 자리 kWh", () => {
    const bars = hourBars(
      hourly({ 7: 62.44, 8: 318.6, 10: 1502 }),
      new Date(2026, 11, 3, 10, 5),
    );
    expect(hourlySummary(bars)).toBe(
      "시간대별 발전량(kWh): 07시 62.4, 08시 318.6, 10시 1,502.0(진행 중)",
    );
    expect(
      hourlySummary(hourBars(hourly({}), new Date(2026, 11, 3, 5, 0))),
    ).toBe("시간대별 발전량: 아직 발전량이 없습니다.");
  });
});
