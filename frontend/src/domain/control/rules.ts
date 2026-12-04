/**
 * 인버터 제어 규칙 (CTL-006)
 * - 유효전력: 정격의 0~100 %(정수) 또는 MPPT(출력 제한 해제)
 * - 무효전력: 역률 0.90 범위 안. |Q| ≤ P × tan(acos 0.90), P는 현재 유효전력. +는 지상, −는 진상
 * - 역률: 지상·진상 0.90~1.00 (0.01 단위)
 * - 시간초과 30초 (판정 기준: 운영 시간값)
 */
import type { ControlItem, ControlSetting } from "@/api/types";

export const CONTROL_TIMEOUT_MS = 30_000;
export const MIN_POWER_FACTOR = 0.9;
/** tan(acos 0.90) ≈ 0.4843 */
export const REACTIVE_RATIO = Math.tan(Math.acos(MIN_POWER_FACTOR));

/** 이 화면에서 보내는 제어 항목 */
export type PowerControlItem = Extract<
  ControlItem,
  "active_power" | "reactive_power" | "power_factor"
>;

/** 무효전력 허용 한계(kvar, 절댓값). 소수 첫째 자리로 내림해 입력 범위와 맞춘다. */
export function reactiveLimitKvar(activeKw: number | null): number {
  if (activeKw === null || !(activeKw > 0)) return 0;
  return Math.floor(activeKw * REACTIVE_RATIO * 10) / 10;
}

/** 화면 입력값 */
export type ControlInput =
  | { item: "active_power"; mode: "mppt" }
  | { item: "active_power"; mode: "value"; percent: string }
  | { item: "reactive_power"; kvar: string }
  | { item: "power_factor"; direction: "lagging" | "leading"; value: string };

export type ValidationResult =
  | { ok: true; setting: Exclude<ControlSetting, null> }
  | { ok: false; message: string };

const decimals = (s: string) => (s.includes(".") ? s.split(".")[1].length : 0);
const parse = (s: string) => {
  const t = s.trim();
  return /^-?\d+(\.\d+)?$/.test(t)
    ? { n: Number(t), digits: decimals(t) }
    : null;
};

/**
 * 입력값 검사. activeKw는 고른 인버터의 현재 유효전력(무효전력 한계 계산용).
 */
export function validateControl(
  input: ControlInput,
  activeKw: number | null,
): ValidationResult {
  switch (input.item) {
    case "active_power": {
      if (input.mode === "mppt") return { ok: true, setting: { kind: "mppt" } };
      const v = parse(input.percent);
      if (!v || v.digits > 0 || v.n < 0 || v.n > 100) {
        return {
          ok: false,
          message: "유효전력은 정격의 0~100 % 사이 정수로 입력하세요.",
        };
      }
      return { ok: true, setting: { kind: "percent", value: v.n } };
    }
    case "reactive_power": {
      const limit = reactiveLimitKvar(activeKw);
      if (limit === 0) {
        return {
          ok: false,
          message: "유효전력이 없어 무효전력을 지정할 수 없습니다.",
        };
      }
      const v = parse(input.kvar);
      if (!v || v.digits > 1 || Math.abs(v.n) > limit) {
        return {
          ok: false,
          message: `무효전력은 -${limit.toFixed(1)} ~ ${limit.toFixed(1)} kvar(소수 첫째 자리까지)로 입력하세요.`,
        };
      }
      return {
        ok: true,
        setting: { kind: "kvar", value: v.n === 0 ? 0 : v.n },
      };
    }
    case "power_factor": {
      const v = parse(input.value);
      if (!v || v.digits > 2 || v.n < MIN_POWER_FACTOR || v.n > 1) {
        return {
          ok: false,
          message: "역률은 0.90~1.00 사이로 입력하세요(소수 둘째 자리까지).",
        };
      }
      return {
        ok: true,
        setting: { kind: "power_factor", mode: input.direction, value: v.n },
      };
    }
  }
}

/** 제어를 요청할 수 없는 이유. 없으면 null */
export function controlBlockReason(inverter: {
  commOk: boolean;
  pending: boolean;
}): string | null {
  if (!inverter.commOk)
    return "통신 비정상(OLD) 인버터는 제어를 요청할 수 없습니다.";
  if (inverter.pending)
    return "처리 중인 제어 요청이 있습니다. 결과가 나온 뒤 다시 요청하세요.";
  return null;
}
