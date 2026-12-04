/**
 * 설비 포인트 (PNT-001). 포인트마다 이름, 단위, 표시 소수 자리를 정한다.
 * 단위·소수점은 정의서 규칙을 따른다: kW·kvar 소수 첫째(MON-009), V·A 정수(MON-012, 013).
 * 온도는 기준이 없어 소수 첫째 자리로 정했다(목업 38.2 ℃).
 */
import { formatNumber, OLD_TEXT } from "@/lib/format";

export type DeviceKind = "inverter" | "irradiance_meter";

export type PointKey =
  | "active_power"
  | "reactive_power"
  | "voltage_r"
  | "voltage_s"
  | "voltage_t"
  | "current_r"
  | "current_s"
  | "current_t"
  | "temperature"
  | "dc_voltage"
  | "dc_current"
  | "irradiance";

export type PointDef = {
  key: PointKey;
  name: string;
  unit: string;
  digits: number;
};

export const INVERTER_POINTS: readonly PointDef[] = [
  { key: "active_power", name: "유효전력", unit: "kW", digits: 1 },
  { key: "reactive_power", name: "무효전력", unit: "kvar", digits: 1 },
  { key: "voltage_r", name: "R상 전압", unit: "V", digits: 0 },
  { key: "voltage_s", name: "S상 전압", unit: "V", digits: 0 },
  { key: "voltage_t", name: "T상 전압", unit: "V", digits: 0 },
  { key: "current_r", name: "R상 전류", unit: "A", digits: 0 },
  { key: "current_s", name: "S상 전류", unit: "A", digits: 0 },
  { key: "current_t", name: "T상 전류", unit: "A", digits: 0 },
  { key: "temperature", name: "내부 온도", unit: "℃", digits: 1 },
  { key: "dc_voltage", name: "DC 전압", unit: "V", digits: 0 },
  { key: "dc_current", name: "DC 전류", unit: "A", digits: 0 },
];

export const IRRADIANCE_POINTS: readonly PointDef[] = [
  { key: "irradiance", name: "경사면 일사량", unit: "W/m²", digits: 0 },
];

export const DEVICE_POINTS: Record<DeviceKind, readonly PointDef[]> = {
  inverter: INVERTER_POINTS,
  irradiance_meter: IRRADIANCE_POINTS,
};

const DEFS = new Map(
  [...INVERTER_POINTS, ...IRRADIANCE_POINTS].map((d) => [d.key, d]),
);
export const pointDef = (key: PointKey): PointDef => DEFS.get(key)!;

/** 포인트 상태: 통신 기준(정상 / OLD) */
export type PointStatus = "normal" | "old";

/** 현재값 표시. OLD(값 null)는 "--" */
export const formatPointValue = (key: PointKey, value: number | null) =>
  value === null ? OLD_TEXT : formatNumber(value, pointDef(key).digits);

export type PointFilter = {
  /** 빈 문자열이면 전체 설비 */
  deviceId: string;
  status: PointStatus | "";
  /** 포인트명 검색어(앞뒤 공백 무시, 부분 일치, 영문 대소문자 무시) */
  q: string;
};

export function matchesPoint(
  p: { deviceId: string; name: string; status: PointStatus },
  f: PointFilter,
): boolean {
  const q = f.q.trim().toLowerCase();
  return (
    (!f.deviceId || p.deviceId === f.deviceId) &&
    (!f.status || p.status === f.status) &&
    (!q || p.name.toLowerCase().includes(q))
  );
}
