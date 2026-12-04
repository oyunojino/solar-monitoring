/**
 * 가상 제어 이력. 실제 제어(8단계)와 IV 스캔·기동정지(9단계)가 생기면 그 요청도 여기에 쌓는다.
 */
import type {
  ControlItem,
  ControlRecord,
  ControlRequest,
  ControlRequestStatus,
  ControlResult,
  ControlSetting,
} from "@/api/types";
import { CONTROL_TIMEOUT_MS } from "@/domain/control/rules";
import { addControlEffect } from "./controlEffects";
import { finishedScanRecords } from "./ivscans";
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
/** 발전소가 등록·수정되면 생성 이력을 다시 만든다. */
export const forgetControlHistory = () => {
  cache = null;
};

/* ---------- 화면이 보낸 제어 요청 (CTL-006) ---------- */

const REQUESTS_KEY = "mock:control-requests";

/** 요청 → 전송 단계 경계 */
const SENDING_AFTER_MS = 1000;

/** 결과 흉내. 테스트에서 결과와 지연을 정한다. */
export const controlOutcomeSettings: {
  /** 정하면 항상 이 결과 */
  force: ControlRequestStatus | null;
  /** 성공·실패까지 걸리는 시간(ms) 범위 */
  delayMs: [number, number];
} = { force: null, delayMs: [2000, 4000] };

type StoredRequest = Omit<ControlRequest, "status" | "finishedAt"> & {
  plantName: string;
  requester: { id: string; name: string };
  outcome: "success" | "failure" | "timeout";
  decidedAtMs: number;
};

const readRequests = () => readJson<StoredRequest[]>(REQUESTS_KEY, []);

function statusOf(r: StoredRequest, nowMs: number): ControlRequestStatus {
  const requestedMs = new Date(r.requestedAt).getTime();
  if (nowMs >= r.decidedAtMs) return r.outcome;
  return nowMs - requestedMs < SENDING_AFTER_MS ? "requested" : "sending";
}

const toRequest = (r: StoredRequest, nowMs: number): ControlRequest => {
  const status = statusOf(r, nowMs);
  const done = status !== "requested" && status !== "sending";
  return {
    id: r.id,
    plantId: r.plantId,
    inverterId: r.inverterId,
    inverterName: r.inverterName,
    item: r.item,
    setting: r.setting,
    requestedAt: r.requestedAt,
    status,
    finishedAt: done ? new Date(r.decidedAtMs).toISOString() : null,
  };
};

function pickOutcome(): StoredRequest["outcome"] {
  const forced = controlOutcomeSettings.force;
  if (forced === "success" || forced === "failure" || forced === "timeout")
    return forced;
  const r = Math.random();
  return r < 0.85 ? "success" : r < 0.93 ? "failure" : "timeout";
}

/** 제어 요청을 남긴다. 성공할 요청이면 결과 시각부터 설정을 가상 발전에 반영한다. */
export function createControlRequest(
  input: Omit<StoredRequest, "id" | "requestedAt" | "outcome" | "decidedAtMs">,
  now: Date,
): ControlRequest {
  const nowMs = now.getTime();
  const outcome = pickOutcome();
  const [min, max] = controlOutcomeSettings.delayMs;
  const decidedAtMs =
    outcome === "timeout"
      ? nowMs + CONTROL_TIMEOUT_MS
      : nowMs + min + Math.floor(Math.random() * (max - min + 1));
  const stored: StoredRequest = {
    ...input,
    id: `cr-${nowMs}-${Math.floor(Math.random() * 1e6)}`,
    requestedAt: now.toISOString(),
    outcome,
    decidedAtMs,
  };
  writeStore(
    REQUESTS_KEY,
    JSON.stringify([stored, ...readRequests()].slice(0, 500)),
  );
  if (outcome === "success") {
    addControlEffect({
      inverterId: stored.inverterId,
      atMs: decidedAtMs,
      item: stored.item,
      setting: stored.setting,
    });
  }
  return toRequest(stored, nowMs);
}

export function controlRequest(
  id: string,
  now: Date,
): (ControlRequest & { requesterId: string }) | null {
  const r = readRequests().find((x) => x.id === id);
  return r
    ? { ...toRequest(r, now.getTime()), requesterId: r.requester.id }
    : null;
}

/** 인버터의 처리 중 요청 */
export function pendingRequest(
  inverterId: string,
  now: Date,
): ControlRequest | null {
  const nowMs = now.getTime();
  const r = readRequests().find(
    (x) => x.inverterId === inverterId && nowMs < x.decidedAtMs,
  );
  return r ? toRequest(r, nowMs) : null;
}

/** 결과가 나온 요청을 이력 형태로 */
function finishedRecords(now: Date): ControlRecord[] {
  const nowMs = now.getTime();
  return readRequests()
    .filter((r) => nowMs >= r.decidedAtMs)
    .map((r) => ({
      id: r.id,
      requestedAt: r.requestedAt,
      requester: r.requester,
      plantId: r.plantId,
      plantName: r.plantName,
      inverterId: r.inverterId,
      inverterName: r.inverterName,
      item: r.item,
      setting: r.setting,
      result: r.outcome as ControlResult,
    }));
}

/** 모든 제어 이력, 요청 시각 최신순 */
export function buildControls(now: Date): ControlRecord[] {
  const key = dayIndex(now);
  if (cache?.key !== key) cache = { key, records: generated(now) };
  return [
    ...finishedRecords(now),
    ...finishedScanRecords(now),
    ...cache.records,
  ]
    .filter((c) => new Date(c.requestedAt) <= now)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}
