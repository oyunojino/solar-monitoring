/**
 * 설비 등록·연결 (DEV-001 ~ 003). 설비 ID는 서버가 붙인다(인버터 "INV-001", 센서 "SEN-001").
 * 입력 범위(자체 설정): 모델명 1~30자, 인버터 정격 0.1~1,000 kW(소수 첫째 자리). 센서는 정격 없음.
 */
import { formatNumber } from "@/lib/format";
import { parseDecimal1 } from "@/domain/plant/profile";

export type DeviceType =
  "inverter" | "irradiance_sensor" | "temperature_sensor";
export const DEVICE_TYPES: readonly DeviceType[] = [
  "inverter",
  "irradiance_sensor",
  "temperature_sensor",
];
export const DEVICE_TYPE_LABEL: Record<DeviceType, string> = {
  inverter: "인버터",
  irradiance_sensor: "일사량 센서",
  temperature_sensor: "온도 센서",
};
export const isSensor = (t: DeviceType) => t !== "inverter";

export const DEVICE_LIMITS = { modelMax: 30, ratedKw: [0.1, 1_000] } as const;

export type DeviceInput = {
  type: DeviceType;
  model: string;
  ratedKw: number | null;
};
export type DeviceDraft = { type: DeviceType; model: string; ratedKw: string };
export type DeviceDraftErrors = Partial<Record<"model" | "ratedKw", string>>;

export function checkDeviceDraft(
  d: DeviceDraft,
): { ok: true; input: DeviceInput } | { ok: false; errors: DeviceDraftErrors } {
  const errors: DeviceDraftErrors = {};
  const model = d.model.trim();
  if (!model) errors.model = "모델명을 입력하세요.";
  else if (model.length > DEVICE_LIMITS.modelMax)
    errors.model = `${DEVICE_LIMITS.modelMax}자 이하로 입력하세요.`;
  let ratedKw: number | null = null;
  if (!isSensor(d.type)) {
    ratedKw = parseDecimal1(d.ratedKw);
    const [min, max] = DEVICE_LIMITS.ratedKw;
    if (!d.ratedKw.trim()) errors.ratedKw = "값을 입력하세요.";
    else if (ratedKw === null)
      errors.ratedKw = "숫자를 소수 첫째 자리까지 입력하세요.";
    else if (ratedKw < min || ratedKw > max)
      errors.ratedKw = `${min}~${formatNumber(max, 0)} kW 사이로 입력하세요.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: { type: d.type, model, ratedKw } };
}

/** 정격 표시: "100.0 kW", 센서는 "-" */
export const formatRated = (ratedKw: number | null) =>
  ratedKw === null ? "-" : `${formatNumber(ratedKw, 1)} kW`;

/** 서버에서 받은 숫자 입력을 글자 그대로 검사하기 위한 변환 */
export const numberText = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? String(v) : "";
