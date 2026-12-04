/**
 * 발전소 기본 정보·계약 (PLNT-001 ~ 003). 입력 검사는 화면과 가짜 API가 함께 쓴다.
 * 범위(자체 설정): 발전소명 1~30자(중복 불가), 위치 1~40자, 설비용량 0.1~10,000 kW,
 * 준공일은 오늘 이전, 계약 단가 0~1,000원/kWh, REC 가중치 0.1~5.0. 숫자는 소수 첫째 자리까지.
 */
import { formatNumber, OLD_TEXT } from "@/lib/format";

export type GridType = "high" | "low";
export type ContractType = "fixed" | "spot";

export const GRID_TYPE_LABEL: Record<GridType, string> = {
  high: "고압 연계",
  low: "저압 연계",
};
export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  fixed: "고정가격계약",
  spot: "현물(SMP+REC)",
};
export const GRID_TYPES: readonly GridType[] = ["high", "low"];
export const CONTRACT_TYPES: readonly ContractType[] = ["fixed", "spot"];

export const PLANT_LIMITS = {
  nameMax: 30,
  regionMax: 40,
  capacityKw: [0.1, 10_000],
  unitPrice: [0, 1_000],
  recWeight: [0.1, 5],
} as const;

export type PlantContract = {
  type: ContractType;
  /** 고정가격계약 단가(원/kWh). 현물은 SMP가 변하므로 null */
  unitPrice: number | null;
  recWeight: number;
};

export type PlantInput = {
  name: string;
  /** "전남 해남군" */
  region: string;
  capacityKw: number;
  /** YYYY-MM-DD */
  installedOn: string;
  gridType: GridType;
  contract: PlantContract;
};

/** 입력 중인 값(글자 그대로) */
export type PlantDraft = {
  name: string;
  region: string;
  capacityKw: string;
  installedOn: string;
  gridType: GridType;
  contractType: ContractType;
  unitPrice: string;
  recWeight: string;
};

export type PlantDraftErrors = Partial<Record<keyof PlantDraft, string>>;

export const EMPTY_PLANT_DRAFT: PlantDraft = {
  name: "",
  region: "",
  capacityKw: "",
  installedOn: "",
  gridType: "high",
  contractType: "fixed",
  unitPrice: "",
  recWeight: "1.0",
};

export function toPlantDraft(p: PlantInput): PlantDraft {
  return {
    name: p.name,
    region: p.region,
    capacityKw: p.capacityKw.toFixed(1),
    installedOn: p.installedOn,
    gridType: p.gridType,
    contractType: p.contract.type,
    unitPrice:
      p.contract.unitPrice === null ? "" : p.contract.unitPrice.toFixed(1),
    recWeight: p.contract.recWeight.toFixed(1),
  };
}

/** 소수 첫째 자리까지의 0 이상 숫자. 아니면 null */
export function parseDecimal1(text: string): number | null {
  const t = text.trim();
  return /^\d+(\.\d)?$/.test(t) ? Number(t) : null;
}

const isDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
};

function rangeError(
  text: string,
  [min, max]: readonly [number, number],
  unit: string,
  /** 범위 표시 소수 자리 */
  digits: number,
): string | null {
  const v = parseDecimal1(text);
  if (!text.trim()) return "값을 입력하세요.";
  if (v === null) return "숫자를 소수 첫째 자리까지 입력하세요.";
  if (v < min || v > max)
    return `${formatNumber(min, min % 1 ? 1 : digits)}~${formatNumber(max, digits)}${unit} 사이로 입력하세요.`;
  return null;
}

/**
 * 입력을 검사한다. 오류가 없으면 저장할 값을 돌려준다.
 * takenNames: 다른 발전소 이름(수정 중인 발전소 제외), today: YYYY-MM-DD
 */
export function checkPlantDraft(
  d: PlantDraft,
  { today, takenNames }: { today: string; takenNames: readonly string[] },
): { ok: true; input: PlantInput } | { ok: false; errors: PlantDraftErrors } {
  const errors: PlantDraftErrors = {};
  const name = d.name.trim();
  const region = d.region.trim();
  if (!name) errors.name = "발전소명을 입력하세요.";
  else if (name.length > PLANT_LIMITS.nameMax)
    errors.name = `${PLANT_LIMITS.nameMax}자 이하로 입력하세요.`;
  else if (takenNames.includes(name)) errors.name = "이미 있는 발전소명입니다.";
  if (!region) errors.region = "위치를 입력하세요.";
  else if (region.length > PLANT_LIMITS.regionMax)
    errors.region = `${PLANT_LIMITS.regionMax}자 이하로 입력하세요.`;
  const capacity = rangeError(d.capacityKw, PLANT_LIMITS.capacityKw, " kW", 0);
  if (capacity) errors.capacityKw = capacity;
  if (!isDate(d.installedOn)) errors.installedOn = "준공일을 입력하세요.";
  else if (d.installedOn > today)
    errors.installedOn = "오늘 이후 날짜는 입력할 수 없습니다.";
  if (d.contractType === "fixed") {
    const price = rangeError(d.unitPrice, PLANT_LIMITS.unitPrice, "원", 0);
    if (price) errors.unitPrice = price;
  }
  const rec = rangeError(d.recWeight, PLANT_LIMITS.recWeight, "", 1);
  if (rec) errors.recWeight = rec;
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    input: {
      name,
      region,
      capacityKw: parseDecimal1(d.capacityKw)!,
      installedOn: d.installedOn,
      gridType: d.gridType,
      contract: {
        type: d.contractType,
        unitPrice:
          d.contractType === "fixed" ? parseDecimal1(d.unitPrice)! : null,
        recWeight: parseDecimal1(d.recWeight)!,
      },
    },
  };
}

/** 지역 필터용 시·도: "전남 해남군" → "전남" */
export const provinceOf = (region: string) =>
  region.trim().split(/\s+/)[0] ?? "";

/** 계약 단가 표시: "158.0 원/kWh", 현물은 "SMP 연동" */
export const formatUnitPrice = (c: PlantContract) =>
  c.type === "spot"
    ? "SMP 연동"
    : c.unitPrice === null
      ? OLD_TEXT
      : `${formatNumber(c.unitPrice, 1)} 원/kWh`;
