import { describe, expect, it } from "vitest";
import { checkDeviceDraft, formatRated } from "./devices";

const errors = (d: Parameters<typeof checkDeviceDraft>[0]) => {
  const r = checkDeviceDraft(d);
  return r.ok ? {} : r.errors;
};

describe("설비 등록 입력 검사 (DEV-001)", () => {
  it("인버터: 모델명과 정격 0.1~1,000 kW", () => {
    expect(
      checkDeviceDraft({
        type: "inverter",
        model: " SV-100K ",
        ratedKw: "100",
      }),
    ).toEqual({
      ok: true,
      input: { type: "inverter", model: "SV-100K", ratedKw: 100 },
    });
    expect(errors({ type: "inverter", model: "", ratedKw: "" })).toEqual({
      model: "모델명을 입력하세요.",
      ratedKw: "값을 입력하세요.",
    });
    expect(
      errors({ type: "inverter", model: "가".repeat(31), ratedKw: "1000.1" }),
    ).toEqual({
      model: "30자 이하로 입력하세요.",
      ratedKw: "0.1~1,000 kW 사이로 입력하세요.",
    });
    expect(
      errors({ type: "inverter", model: "A", ratedKw: "1.25" }).ratedKw,
    ).toBe("숫자를 소수 첫째 자리까지 입력하세요.");
  });

  it("센서는 정격 없음", () => {
    expect(
      checkDeviceDraft({
        type: "irradiance_sensor",
        model: "IR-100",
        ratedKw: "abc",
      }),
    ).toEqual({
      ok: true,
      input: { type: "irradiance_sensor", model: "IR-100", ratedKw: null },
    });
    expect(formatRated(null)).toBe("-");
    expect(formatRated(99.75)).toBe("99.8 kW");
  });
});
