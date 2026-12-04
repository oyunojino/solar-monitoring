/**
 * 가상 제어 이력. 실제 제어(8단계)와 IV 스캔·기동정지(9단계)가 생기면 그 요청도 여기에 쌓는다.
 */
import type {
  ControlItem,
  ControlRecord,
  ControlResult,
  ControlSetting,
} from "@/api/types";
import { inverterName, PLANTS } from "./plants";
import { dayIndex, mix, plantModel, startOfDay } from "./sim";
import { readJson, writeStore } from "./storage";

const DAY = 86_400_000;
const HISTORY_DAYS = 400;

/** 제어를 요청한 사람(가상). 데모 계정 두 명과 가상 운영자 한 명 */
export const REQUESTERS = [
  { id: "u-admin", name: "김관리" },
  { id: "u-operator", name: "이운영" },
  { id: "u-operator-2", name: "최운영" },
];

const ITEMS: ControlItem[] = [
  "active_power",
  "active_power",
  "power_factor",
  "reactive_power",
  "iv_scan",
  "inverter_stop",
  "inverter_start",
];

function settingOf(item: ControlItem, r: number): ControlSetting {
  switch (item) {
    case "active_power":
      return r < 0.15
        ? { kind: "mppt" }
        : { kind: "percent", value: 50 + Math.floor(r * 6) * 10 };
    case "reactive_power":
      return { kind: "kvar", value: Math.round(r * 300) / 10 };
    case "power_factor":
      return {
        kind: "power_factor",
        mode: r < 0.7 ? "lagging" : "leading",
        value: 0.9 + Math.floor(r * 10) / 100,
      };
    default:
      return null;
  }
}

function resultOf(item: ControlItem, r: number): ControlResult {
  if (item === "iv_scan") return r < 0.9 ? "completed" : "failure";
  return r < 0.85 ? "success" : r < 0.93 ? "failure" : "timeout";
}

function generated(now: Date): ControlRecord[] {
  const records: ControlRecord[] = [];
  const today = startOfDay(now);
  for (const seed of PLANTS) {
    const { hash, installedOn } = plantModel(seed);
    const first = Math.max(
      installedOn.getTime(),
      today.getTime() - HISTORY_DAYS * DAY,
    );
    for (
      let d = startOfDay(new Date(first));
      d < today;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
    ) {
      const idx = dayIndex(d);
      if (mix(hash, idx, 401) >= 0.06) continue;
      const item = ITEMS[Math.floor(mix(hash, idx, 402) * ITEMS.length)];
      const inv = 1 + Math.floor(mix(hash, idx, 403) * seed.inverterCount);
      const requester =
        REQUESTERS[Math.floor(mix(hash, idx, 404) * REQUESTERS.length)];
      const at =
        d.getTime() +
        (8 * 60 + Math.floor(mix(hash, idx, 405) * 600)) * 60_000 +
        8_000;
      const r = mix(hash, idx, 406);
      records.push({
        id: `c-${seed.id}-${at}`,
        requestedAt: new Date(at).toISOString(),
        requester,
        plantId: seed.id,
        plantName: seed.name,
        inverterId: `${seed.id}-inv${inv}`,
        inverterName: inverterName(inv),
        item,
        setting: settingOf(item, r),
        result: resultOf(item, mix(hash, idx, 407)),
      });
    }
  }
  return records;
}

let cache: { key: number; records: ControlRecord[] } | null = null;

/* 8·9단계에서 화면이 보낸 제어 요청을 여기에 남긴다. */
const SAVED_KEY = "mock:control-records";

export function saveControlRecord(record: ControlRecord) {
  const saved = readJson<ControlRecord[]>(SAVED_KEY, []);
  writeStore(SAVED_KEY, JSON.stringify([record, ...saved].slice(0, 500)));
}

/** 모든 제어 이력, 요청 시각 최신순 */
export function buildControls(now: Date): ControlRecord[] {
  const key = dayIndex(now);
  if (cache?.key !== key) cache = { key, records: generated(now) };
  return [...readJson<ControlRecord[]>(SAVED_KEY, []), ...cache.records]
    .filter((c) => new Date(c.requestedAt) <= now)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}
