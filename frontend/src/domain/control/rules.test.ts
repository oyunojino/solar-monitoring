import { describe, expect, it } from "vitest";
import { formatKvar, formatPowerFactor } from "@/lib/format";
import {
  controlBlockReason,
  reactiveLimitKvar,
  validateControl,
} from "./rules";

describe("인버터 제어 규칙 (CTL-006)", () => {
  it("무효전력 한계는 현재 유효전력 × tan(acos 0.90), 소수 첫째 자리 내림", () => {
    expect(reactiveLimitKvar(76.8)).toBe(37.1);
    expect(reactiveLimitKvar(100)).toBe(48.4);
    expect(reactiveLimitKvar(0)).toBe(0);
    expect(reactiveLimitKvar(null)).toBe(0);
  });

  it("유효전력: MPPT 또는 0~100 정수 %", () => {
    expect(validateControl({ item: "active_power", mode: "mppt" }, 50)).toEqual(
      { ok: true, setting: { kind: "mppt" } },
    );
    expect(
      validateControl(
        { item: "active_power", mode: "value", percent: "80" },
        50,
      ),
    ).toEqual({
      ok: true,
      setting: { kind: "percent", value: 80 },
    });
    for (const bad of ["", "-1", "101", "80.5", "abc"]) {
      expect(
        validateControl(
          { item: "active_power", mode: "value", percent: bad },
          50,
        ).ok,
      ).toBe(false);
    }
    expect(
      validateControl({ item: "active_power", mode: "value", percent: "0" }, 0)
        .ok,
    ).toBe(true);
  });

  it("무효전력: 한계 안, 소수 첫째 자리까지, 음수(진상) 허용", () => {
    expect(
      validateControl({ item: "reactive_power", kvar: "-37.1" }, 76.8),
    ).toEqual({
      ok: true,
      setting: { kind: "kvar", value: -37.1 },
    });
    const over = validateControl(
      { item: "reactive_power", kvar: "37.2" },
      76.8,
    );
    expect(over).toEqual({
      ok: false,
      message: "무효전력은 -37.1 ~ 37.1 kvar(소수 첫째 자리까지)로 입력하세요.",
    });
    expect(
      validateControl({ item: "reactive_power", kvar: "1.25" }, 76.8).ok,
    ).toBe(false);
    expect(validateControl({ item: "reactive_power", kvar: "0" }, 0)).toEqual({
      ok: false,
      message: "유효전력이 없어 무효전력을 지정할 수 없습니다.",
    });
  });

  it("역률: 0.90~1.00, 소수 둘째 자리까지, 지상·진상", () => {
    expect(
      validateControl(
        { item: "power_factor", direction: "leading", value: "0.95" },
        10,
      ),
    ).toEqual({
      ok: true,
      setting: { kind: "power_factor", mode: "leading", value: 0.95 },
    });
    for (const bad of ["0.89", "1.01", "0.955", ""]) {
      expect(
        validateControl(
          { item: "power_factor", direction: "lagging", value: bad },
          10,
        ).ok,
      ).toBe(false);
    }
    expect(
      validateControl(
        { item: "power_factor", direction: "lagging", value: "1" },
        10,
      ).ok,
    ).toBe(true);
  });

  it("OLD 인버터와 처리 중 요청은 막는다", () => {
    expect(controlBlockReason({ commOk: false, pending: false })).toMatch(
      /OLD/,
    );
    expect(controlBlockReason({ commOk: true, pending: true })).toMatch(
      /처리 중/,
    );
    expect(controlBlockReason({ commOk: true, pending: false })).toBeNull();
  });

  it("표시: kvar 소수 첫째, 역률 소수 셋째", () => {
    expect(formatKvar(2.46)).toBe("2.5");
    expect(formatKvar(-10)).toBe("-10.0");
    expect(formatPowerFactor(0.9994)).toBe("0.999");
    expect(formatPowerFactor(null, { old: true })).toBe("--");
  });
});
