import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatCurrent,
  formatIvCurrent,
  formatReceivedAt,
  formatKw,
  formatKwh,
  formatPercent,
  formatVoltage,
} from "./format";

describe("kW, kWh (MON-009, MON-010)", () => {
  it.each([
    [2526.14, "2,526.1"],
    [2526.15, "2,526.2"],
    [1234567.89, "1,234,567.9"],
    [0, "0.0"],
    [0.04, "0.0"],
    [-0.04, "0.0"],
    [12, "12.0"],
  ])("%s → %s", (value, expected) => {
    expect(formatKw(value)).toBe(expected);
    expect(formatKwh(value)).toBe(expected);
  });

  it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY])(
    "값이 없으면(%s) 0.0",
    (v) => {
      expect(formatKw(v)).toBe("0.0");
      expect(formatKwh(v)).toBe("0.0");
    },
  );
});

describe("전압 V, 전류 A (MON-012, MON-013)", () => {
  it("정수로 반올림하고 천단위 쉼표를 붙인다", () => {
    expect(formatVoltage(380.4)).toBe("380");
    expect(formatVoltage(380.5)).toBe("381");
    expect(formatCurrent(1234.6)).toBe("1,235");
  });

  it("값이 없으면 0", () => {
    expect(formatVoltage(null)).toBe("0");
    expect(formatCurrent(undefined)).toBe("0");
    // IV 스캔 포인트 전류는 소수 둘째 자리
    expect(formatIvCurrent(3.876)).toBe("3.88");
    expect(formatIvCurrent(0)).toBe("0.00");
  });

  it("OLD면 --", () => {
    expect(formatVoltage(380, { old: true })).toBe("--");
    expect(formatCurrent(null, { old: true })).toBe("--");
  });
});

describe("이용률 % (MON-014)", () => {
  it("소수 첫째 자리", () => {
    expect(formatPercent(50.649)).toBe("50.6");
    expect(formatPercent(100)).toBe("100.0");
    expect(formatPercent(null)).toBe("0.0");
  });
});

describe("시각", () => {
  it("24시간 HH:MM, HH:MM:SS", () => {
    const d = new Date(2026, 11, 3, 9, 5, 7);
    expect(formatClock(d)).toBe("09:05");
    expect(formatClock(d, { seconds: true })).toBe("09:05:07");
    expect(formatClock(new Date(2026, 11, 3, 0, 0, 0))).toBe("00:00");
  });

  it("잘못된 값이면 --", () => {
    expect(formatClock("not-a-date")).toBe("--");
  });
});

describe("수신 시각", () => {
  const now = new Date(2026, 11, 3, 12, 0, 0);
  it("오늘은 시분초, 다른 날은 월.일을 붙인다", () => {
    expect(
      formatReceivedAt(new Date(2026, 11, 3, 9, 5, 7).toISOString(), now),
    ).toBe("09:05:07");
    expect(
      formatReceivedAt(new Date(2026, 11, 2, 18, 10, 33).toISOString(), now),
    ).toBe("12.02 18:10:33");
    expect(formatReceivedAt(null, now)).toBe("--");
  });
});
