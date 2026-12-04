/**
 * 성공한 제어 설정을 가상 발전에 반영한다.
 * 유효전력 제한은 출력 상한, 무효전력·역률 설정은 무효전력을 정한다. 설정이 효력을 갖는 시각부터 적용한다.
 * sim.ts가 쓰므로 plants.ts·controls.ts에 의존하지 않는다.
 */
import type { ControlItem, ControlSetting } from "@/api/types";
import { REACTIVE_RATIO } from "@/domain/control/rules";
import { readStore, writeStore } from "./storage";

export type ControlEffect = {
  inverterId: string;
  /** 효력 시각(ms) */
  atMs: number;
  item: Exclude<ControlItem, "iv_scan">;
  setting: ControlSetting;
};

const KEY = "mock:control-effects";
let cache: { raw: string | null; byInverter: Map<string, ControlEffect[]> } = {
  raw: null,
  byInverter: new Map(),
};

/** 인버터별 설정 변경(시각순) */
export function controlEffects(): Map<string, ControlEffect[]> {
  const raw = readStore(KEY);
  if (raw !== cache.raw) {
    const byInverter = new Map<string, ControlEffect[]>();
    let list: ControlEffect[] = [];
    try {
      list = raw ? (JSON.parse(raw) as ControlEffect[]) : [];
    } catch {
      list = [];
    }
    for (const e of [...list].sort((a, b) => a.atMs - b.atMs)) {
      byInverter.set(e.inverterId, [
        ...(byInverter.get(e.inverterId) ?? []),
        e,
      ]);
    }
    cache = { raw, byInverter };
  }
  return cache.byInverter;
}

export function addControlEffect(effect: ControlEffect) {
  const raw = readStore(KEY);
  const list = raw ? (JSON.parse(raw) as ControlEffect[]) : [];
  writeStore(KEY, JSON.stringify([...list, effect]));
}

function lastAt(
  effects: readonly ControlEffect[] | undefined,
  ms: number,
  items: readonly ControlItem[],
) {
  if (!effects) return null;
  let found: ControlEffect | null = null;
  for (const e of effects) {
    if (e.atMs > ms) break;
    if (items.includes(e.item)) found = e;
  }
  return found;
}

/** 정지 명령으로 멈춘 상태 (IVS-005) */
export function stoppedAt(
  effects: readonly ControlEffect[] | undefined,
  ms: number,
): boolean {
  return (
    lastAt(effects, ms, ["inverter_start", "inverter_stop"])?.item ===
    "inverter_stop"
  );
}

/** 출력 상한(정격 대비 0~1). 정지면 0, 제한이 없거나 MPPT면 1 */
export function outputLimitAt(
  effects: readonly ControlEffect[] | undefined,
  ms: number,
): number {
  if (stoppedAt(effects, ms)) return 0;
  const e = lastAt(effects, ms, ["active_power"]);
  return e?.setting?.kind === "percent" ? e.setting.value / 100 : 1;
}

/** 기본 운전 역률(지상) */
export const DEFAULT_POWER_FACTOR = 0.999;

/** 유효전력 p(kW)일 때 무효전력(kvar, +지상)과 역률 */
export function reactiveAt(
  effects: readonly ControlEffect[] | undefined,
  ms: number,
  p: number,
): { kvar: number; powerFactor: number | null } {
  if (!(p > 0)) return { kvar: 0, powerFactor: null };
  const e = lastAt(effects, ms, ["reactive_power", "power_factor"]);
  let q: number;
  if (e?.setting?.kind === "kvar") {
    const limit = p * REACTIVE_RATIO;
    q = Math.max(-limit, Math.min(limit, e.setting.value));
  } else {
    const pf =
      e?.setting?.kind === "power_factor"
        ? e.setting.value
        : DEFAULT_POWER_FACTOR;
    const sign =
      e?.setting?.kind === "power_factor" && e.setting.mode === "leading"
        ? -1
        : 1;
    q = sign * p * Math.tan(Math.acos(pf));
  }
  return { kvar: q, powerFactor: p / Math.hypot(p, q) };
}
