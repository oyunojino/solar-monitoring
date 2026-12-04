import { describe, expect, it } from "vitest";
import { clampLogRange, formatResponseMs, oldestLogDay, rtuName } from "./rtu";

const NOW = new Date(2026, 11, 3, 12, 0, 0);

describe("RTU 통신 로그 기간 (RTU-002, 보관 90일)", () => {
  it("보관 첫날은 오늘 포함 90일 전", () => {
    expect(oldestLogDay(NOW)).toBe("2026-09-05");
  });

  it("기본은 오늘 하루", () => {
    expect(clampLogRange(null, null, NOW)).toEqual({
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(clampLogRange("abc", "2026-13-01", NOW)).toEqual({
      from: "2026-12-03",
      to: "2026-12-03",
    });
  });

  it("보관 기간 밖·미래·순서 뒤집힘을 맞춘다", () => {
    expect(clampLogRange("2026-01-01", "2026-12-01", NOW)).toEqual({
      from: "2026-09-05",
      to: "2026-12-01",
    });
    expect(clampLogRange("2026-12-01", "2026-12-31", NOW)).toEqual({
      from: "2026-12-01",
      to: "2026-12-03",
    });
    expect(clampLogRange("2026-12-02", "2026-11-30", NOW)).toEqual({
      from: "2026-11-30",
      to: "2026-11-30",
    });
    expect(clampLogRange("2026-01-01", "2026-02-01", NOW)).toEqual({
      from: "2026-12-03",
      to: "2026-12-03",
    });
  });
});

describe("RTU 표시", () => {
  it("이름과 응답시간", () => {
    expect(rtuName(1)).toBe("RTU-001");
    expect(formatResponseMs(180)).toBe("180 ms");
    expect(formatResponseMs(1234)).toBe("1,234 ms");
    expect(formatResponseMs(null)).toBe("--");
  });
});
