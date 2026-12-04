import { describe, expect, it } from "vitest";
import {
  checkPlantDraft,
  EMPTY_PLANT_DRAFT,
  formatUnitPrice,
  type PlantDraft,
  provinceOf,
  toPlantDraft,
} from "./profile";

const ok: PlantDraft = {
  name: "새벽발전소",
  region: "경기 여주시",
  capacityKw: "499.0",
  installedOn: "2024-03-02",
  gridType: "high",
  contractType: "fixed",
  unitPrice: "158.0",
  recWeight: "1.0",
};
const check = (d: Partial<PlantDraft>, takenNames: string[] = []) =>
  checkPlantDraft({ ...ok, ...d }, { today: "2026-12-03", takenNames });
const errors = (d: Partial<PlantDraft>, taken?: string[]) => {
  const r = check(d, taken);
  return r.ok ? {} : r.errors;
};

describe("발전소 기본 정보 입력 검사 (PLNT-003)", () => {
  it("올바른 입력은 저장 값으로", () => {
    expect(check({ name: "  새벽발전소 " })).toEqual({
      ok: true,
      input: {
        name: "새벽발전소",
        region: "경기 여주시",
        capacityKw: 499,
        installedOn: "2024-03-02",
        gridType: "high",
        contract: { type: "fixed", unitPrice: 158, recWeight: 1 },
      },
    });
  });

  it("발전소명: 필수, 30자 이하, 중복 불가", () => {
    expect(errors({ name: " " }).name).toBe("발전소명을 입력하세요.");
    expect(errors({ name: "가".repeat(31) }).name).toBe(
      "30자 이하로 입력하세요.",
    );
    expect(errors({ name: "가".repeat(30) }).name).toBeUndefined();
    expect(errors({}, ["새벽발전소"]).name).toBe("이미 있는 발전소명입니다.");
  });

  it("설비용량: 0.1~10,000 kW, 소수 첫째 자리까지", () => {
    expect(errors({ capacityKw: "" }).capacityKw).toBe("값을 입력하세요.");
    expect(errors({ capacityKw: "0" }).capacityKw).toBe(
      "0.1~10,000 kW 사이로 입력하세요.",
    );
    expect(errors({ capacityKw: "10000.1" }).capacityKw).toBe(
      "0.1~10,000 kW 사이로 입력하세요.",
    );
    expect(errors({ capacityKw: "12.34" }).capacityKw).toBe(
      "숫자를 소수 첫째 자리까지 입력하세요.",
    );
    expect(errors({ capacityKw: "-1" }).capacityKw).toBe(
      "숫자를 소수 첫째 자리까지 입력하세요.",
    );
    expect(errors({ capacityKw: "0.1" }).capacityKw).toBeUndefined();
    expect(errors({ capacityKw: "10000" }).capacityKw).toBeUndefined();
  });

  it("준공일: 날짜, 오늘 이전(오늘 포함)", () => {
    expect(errors({ installedOn: "" }).installedOn).toBe(
      "준공일을 입력하세요.",
    );
    expect(errors({ installedOn: "2026-02-30" }).installedOn).toBe(
      "준공일을 입력하세요.",
    );
    expect(errors({ installedOn: "2026-12-04" }).installedOn).toBe(
      "오늘 이후 날짜는 입력할 수 없습니다.",
    );
    expect(errors({ installedOn: "2026-12-03" }).installedOn).toBeUndefined();
  });

  it("계약: 고정가격은 단가 0~1,000원, 현물은 단가 없음. REC 가중치 0.1~5.0", () => {
    expect(errors({ unitPrice: "1000.1" }).unitPrice).toBe(
      "0~1,000원 사이로 입력하세요.",
    );
    expect(errors({ unitPrice: "0" }).unitPrice).toBeUndefined();
    const spot = check({ contractType: "spot", unitPrice: "아무 값" });
    expect(spot.ok && spot.input.contract).toEqual({
      type: "spot",
      unitPrice: null,
      recWeight: 1,
    });
    expect(errors({ recWeight: "0" }).recWeight).toBe(
      "0.1~5.0 사이로 입력하세요.",
    );
    expect(errors({ recWeight: "5.1" }).recWeight).toBe(
      "0.1~5.0 사이로 입력하세요.",
    );
    expect(errors({ recWeight: "1.25" }).recWeight).toBe(
      "숫자를 소수 첫째 자리까지 입력하세요.",
    );
  });

  it("빈 등록 양식은 필수 항목 오류", () => {
    const r = checkPlantDraft(EMPTY_PLANT_DRAFT, {
      today: "2026-12-03",
      takenNames: [],
    });
    expect(r.ok ? [] : Object.keys(r.errors)).toEqual([
      "name",
      "region",
      "capacityKw",
      "installedOn",
      "unitPrice",
    ]);
  });

  it("저장 값을 입력 양식으로, 표시 형식", () => {
    const r = check({});
    expect(r.ok && toPlantDraft(r.input)).toEqual(ok);
    expect(provinceOf(" 전남 해남군")).toBe("전남");
    expect(
      formatUnitPrice({ type: "fixed", unitPrice: 1158, recWeight: 1 }),
    ).toBe("1,158.0 원/kWh");
    expect(
      formatUnitPrice({ type: "spot", unitPrice: null, recWeight: 1 }),
    ).toBe("SMP 연동");
  });
});
