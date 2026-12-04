import { describe, expect, it } from "vitest";
import type { Alarm } from "@/api/types";
import { alarmTarget, formatEventTime, formatSetting } from "./labels";

const NOW = new Date(2026, 11, 3, 12);

describe("이력 표시 (HIS-001)", () => {
  it("발생 시각: 올해는 월.일, 다른 해는 연도를 붙인다", () => {
    expect(
      formatEventTime(new Date(2026, 11, 3, 10, 31, 4).toISOString(), NOW),
    ).toBe("12.03 10:31:04");
    expect(
      formatEventTime(new Date(2025, 11, 31, 9, 5, 0).toISOString(), NOW),
    ).toBe("2025.12.31 09:05:00");
  });

  it("대상·내용", () => {
    const a = (inverterName: string | null, detail: string | null) =>
      ({ inverterName, detail }) as Alarm;
    expect(alarmTarget(a("INV-04", null))).toBe("INV-04");
    expect(alarmTarget(a(null, "정전 감지"))).toBe("정전 감지");
    expect(alarmTarget(a(null, null))).toBe("발전소 전체");
  });

  it("설정값", () => {
    expect(formatSetting({ kind: "percent", value: 80 })).toBe("80 %");
    expect(formatSetting({ kind: "kvar", value: 10 })).toBe("10.0 kvar");
    expect(
      formatSetting({ kind: "power_factor", mode: "lagging", value: 0.95 }),
    ).toBe("지상 0.95");
    expect(
      formatSetting({ kind: "power_factor", mode: "leading", value: 0.9 }),
    ).toBe("진상 0.90");
    expect(formatSetting({ kind: "mppt" })).toBe("MPPT");
    expect(formatSetting(null)).toBe("-");
  });
});
