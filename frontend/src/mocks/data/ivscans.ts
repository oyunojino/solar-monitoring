/**
 * 가상 IV 스캔 (IVS-006 ~ 008).
 * 스트링마다 모듈 20장 직렬(Voc ≈ 41 V × 20), 단락전류는 일사량에 비례한다.
 * 곡선은 인버터·스캔 시각으로 정해지는 값이라 저장하지 않고 다시 만든다.
 */
import type {
  ControlRecord,
  InverterStrings,
  IvPoint,
  IvScan,
  IvScanStatus,
} from "@/api/types";
import { IV_SCAN_LIMIT_MS } from "@/domain/control/ivscan";
import { type PlantSeed, PLANTS } from "./plants";
import { hashOf, irradianceAt, mix, plantModel } from "./sim";
import { readJson, writeStore } from "./storage";

export const STRINGS_PER_INVERTER = 12;
export const POINTS_PER_SCAN = 21;
const MODULES_PER_STRING = 20;
const VOC_PER_MODULE = 41.2;
const ISC_STC = 10.9;

/** 스캔 진행 흉내. 테스트에서 결과와 시간을 정한다. */
export const ivScanSettings: {
  force: Extract<IvScanStatus, "completed" | "failure"> | null;
  waitMs: number;
  runMs: [number, number];
} = { force: null, waitMs: 2000, runMs: [18_000, 22_000] };

type StoredScan = Omit<IvScan, "status" | "finishedAt"> & {
  plantName: string;
  requester: { id: string; name: string };
  outcome: "completed" | "failure";
  decidedAtMs: number;
};

const KEY = "mock:iv-scans";
const readScans = () => readJson<StoredScan[]>(KEY, []);

function statusOf(s: StoredScan, nowMs: number): IvScanStatus {
  if (nowMs >= s.decidedAtMs) return s.outcome;
  return nowMs - new Date(s.requestedAt).getTime() < ivScanSettings.waitMs
    ? "waiting"
    : "running";
}

const toScan = (s: StoredScan, nowMs: number): IvScan => {
  const status = statusOf(s, nowMs);
  const done = status === "completed" || status === "failure";
  return {
    id: s.id,
    plantId: s.plantId,
    inverterId: s.inverterId,
    inverterName: s.inverterName,
    requestedAt: s.requestedAt,
    status,
    finishedAt: done ? new Date(s.decidedAtMs).toISOString() : null,
  };
};

export function createIvScan(
  input: Omit<StoredScan, "id" | "requestedAt" | "outcome" | "decidedAtMs">,
  now: Date,
): IvScan {
  const nowMs = now.getTime();
  const outcome =
    ivScanSettings.force ?? (Math.random() < 0.9 ? "completed" : "failure");
  const [min, max] = ivScanSettings.runMs;
  // 제한시간(3분)을 넘기지 않는다. 넘으면 실패로 본다.
  const decidedAtMs = Math.min(
    nowMs +
      ivScanSettings.waitMs +
      min +
      Math.floor(Math.random() * (max - min + 1)),
    nowMs + IV_SCAN_LIMIT_MS,
  );
  const stored: StoredScan = {
    ...input,
    id: `iv-${nowMs}-${Math.floor(Math.random() * 1e6)}`,
    requestedAt: now.toISOString(),
    outcome,
    decidedAtMs,
  };
  writeStore(KEY, JSON.stringify([stored, ...readScans()].slice(0, 200)));
  return toScan(stored, nowMs);
}

export function ivScan(
  id: string,
  now: Date,
): (IvScan & { requesterId: string }) | null {
  const s = readScans().find((x) => x.id === id);
  return s
    ? { ...toScan(s, now.getTime()), requesterId: s.requester.id }
    : null;
}

export function pendingScan(inverterId: string, now: Date): IvScan | null {
  const nowMs = now.getTime();
  const s = readScans().find(
    (x) => x.inverterId === inverterId && nowMs < x.decidedAtMs,
  );
  return s ? toScan(s, nowMs) : null;
}

/** 결과가 나온 스캔을 제어 이력 형태로 */
export function finishedScanRecords(now: Date): ControlRecord[] {
  const nowMs = now.getTime();
  return readScans()
    .filter((s) => nowMs >= s.decidedAtMs)
    .map((s) => ({
      id: s.id,
      requestedAt: s.requestedAt,
      requester: s.requester,
      plantId: s.plantId,
      plantName: s.plantName,
      inverterId: s.inverterId,
      inverterName: s.inverterName,
      item: "iv_scan",
      setting: null,
      result: s.outcome,
    }));
}

/* ---------- 스트링과 IV 곡선 ---------- */

const pad3 = (n: number) => String(n).padStart(3, "0");

/** 전류가 낮게 나오는 스트링(일부 인버터만). 판정은 하지 않고 곡선으로만 보인다. */
export function weakString(inverterId: string): number | null {
  const h = hashOf(inverterId);
  return h % 3 === 0 ? (h % STRINGS_PER_INVERTER) + 1 : null;
}

/** 경험식 IV 곡선: I = Isc × (1 − C1 × (exp(V / (C2 × Voc)) − 1)) */
export function ivCurve(isc: number, voc: number): IvPoint[] {
  const vmp = 0.82 * voc;
  const imp = 0.94 * isc;
  const c2 = (vmp / voc - 1) / Math.log(1 - imp / isc);
  const c1 = (1 - imp / isc) * Math.exp(-vmp / (c2 * voc));
  return Array.from({ length: POINTS_PER_SCAN }, (_, k) => {
    const v = (voc * k) / (POINTS_PER_SCAN - 1);
    const i = Math.max(0, isc * (1 - c1 * (Math.exp(v / (c2 * voc)) - 1)));
    return { v, i: k === POINTS_PER_SCAN - 1 ? 0 : i };
  });
}

function stringPoints(
  seed: PlantSeed,
  inverterId: string,
  s: number,
  at: Date,
): IvPoint[] {
  const model = plantModel(seed);
  const g = Math.max(irradianceAt(model, at), 0);
  const h = hashOf(`${inverterId}-s${s}`);
  const spread = 1 + (mix(h, 1, 7) - 0.5) * 0.04;
  const weak = weakString(inverterId) === s ? 0.78 : 1;
  const isc = ISC_STC * (g / 1000) * spread * weak;
  const voc =
    VOC_PER_MODULE *
    MODULES_PER_STRING *
    (1 + (mix(h, 2, 7) - 0.5) * 0.01) *
    (g > 0 ? 1 : 0);
  return ivCurve(isc, voc);
}

/** 처음 들어와도 곡선이 보이도록 둔 가상의 지난 스캔: 전날 정오 */
const seededScanAt = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0);

export function inverterStrings(
  inverterId: string,
  now: Date,
): InverterStrings | null {
  const seed = PLANTS.find((p) => inverterId.startsWith(`${p.id}-inv`));
  const n = Number(inverterId.slice(`${seed?.id}-inv`.length));
  if (!seed || !(n >= 1 && n <= seed.inverterCount)) return null;
  const nowMs = now.getTime();
  const latest = readScans().find(
    (s) =>
      s.inverterId === inverterId &&
      s.outcome === "completed" &&
      nowMs >= s.decidedAtMs,
  );
  const at = latest ? new Date(latest.decidedAtMs) : seededScanAt(now);
  const scanId = latest?.id ?? `iv-seed-${inverterId}`;
  return {
    inverterId,
    scan: {
      id: scanId,
      at: at.toISOString(),
      irradianceWm2: irradianceAt(plantModel(seed), at),
    },
    strings: Array.from({ length: STRINGS_PER_INVERTER }, (_, k) => ({
      no: `S-${pad3((n - 1) * STRINGS_PER_INVERTER + k + 1)}`,
      name: `스트링 ${k + 1}`,
      points: stringPoints(seed, inverterId, k + 1, at),
    })),
  };
}
