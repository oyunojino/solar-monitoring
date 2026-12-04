/**
 * 가상 RTU (RTU-001, RTU-002). 발전소마다 RTU 1대가 5분마다 주기통신으로 계측값을 올린다.
 * 로그는 실시간 모니터링과 같은 시뮬레이션에서 만든다: 슬롯을 받았으면 성공, 발전소 통신이 끊겨
 * 어느 설비 값도 받지 못했으면 실패("응답 없음").
 * 가끔 첫 시도가 시간초과로 실패하고 재시도로 받는 경우를 넣는다. 받은 시각은 그대로라 통신상태 판정과 어긋나지 않는다.
 */
import type { Rtu, RtuLog } from "@/api/types";
import { RTU_LOG_RETENTION_DAYS, rtuName } from "@/domain/equipment/rtu";
import { commStatus } from "@/domain/monitoring/rules";
import { parsePeriod } from "@/domain/monitoring/period";
import { type PlantSeed, PLANTS } from "./plants";
import { dayIndex, daySlots, mix, plantModel, startOfDay } from "./sim";
import { activeInjections } from "./simState";
import { targetName } from "@/domain/simulator/rules";

/** 재시도가 생기는 비율 */
const RETRY_RATE = 0.012;
/** 첫 시도 시간초과까지 걸린 시간(재시도는 수신 시각에 성공) */
const RETRY_GAP_MS = 10_000;

export const rtuIdOf = (plantId: string) => `rtu-${plantId}`;

const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** 하루치 로그(시각 오름차순) */
function dayLogs(seed: PlantSeed, day: Date, now: Date): RtuLog[] {
  const model = plantModel(seed);
  const idx = dayIndex(startOfDay(day));
  const rtuId = rtuIdOf(seed.id);
  const nowMs = now.getTime();
  const logs: RtuLog[] = [];
  let s = 0;
  for (const slot of daySlots(model, day, nowMs, nowMs)) {
    s++;
    const received = slot.outputs.some((o) => o !== null);
    if (!received) {
      logs.push({
        id: `${rtuId}-${slot.atMs}`,
        at: new Date(slot.atMs).toISOString(),
        type: "periodic",
        result: "failure",
        responseMs: null,
        message: "응답 없음",
      });
      continue;
    }
    if (mix(model.hash, idx, s + 7919) < RETRY_RATE) {
      logs.push({
        id: `${rtuId}-${slot.atMs}-retry`,
        at: new Date(slot.atMs - RETRY_GAP_MS).toISOString(),
        type: "periodic",
        result: "failure",
        responseMs: null,
        message: "응답 시간초과(재시도)",
      });
    }
    const active = activeInjections(seed.id, slot.slotMs);
    // 지연 주입: 끝난 뒤 밀린 데이터를 받는다(응답 시간 = 끝난 시각 - 원래 수신 시각).
    const delay = active.find(
      (j) => j.type === "delay" && j.target.kind === "rtu",
    );
    logs.push({
      id: `${rtuId}-${slot.atMs}`,
      at: new Date(slot.atMs).toISOString(),
      type: "periodic",
      result: "success",
      responseMs: delay
        ? Math.max(0, delay.endMs - slot.atMs)
        : Math.round(120 + 180 * mix(model.hash, idx, s)),
      message: delay ? "지연 수신" : "정상 수신",
    });
    for (const dup of active.filter((j) => j.type === "duplicate")) {
      logs.push({
        id: `${rtuId}-${slot.atMs}-dup-${dup.id}`,
        at: new Date(slot.atMs + 1000).toISOString(),
        type: "periodic",
        result: "duplicate",
        responseMs: Math.round(120 + 180 * mix(model.hash, idx, s + 31)),
        message: `중복 데이터 수신(${targetName(dup.target)}) · 저장 제외`,
      });
    }
  }
  return logs;
}

/** 기간(YYYY-MM-DD 포함) 로그, 최신순 */
export function rtuLogs(
  seed: PlantSeed,
  from: string,
  to: string,
  now: Date,
): RtuLog[] {
  const start = parsePeriod("day", from)?.start;
  const end = parsePeriod("day", to)?.start;
  if (!start || !end) return [];
  const out: RtuLog[] = [];
  for (let d = end; d >= start; d = addDays(d, -1))
    out.push(...dayLogs(seed, d, now).reverse());
  return out;
}

export function rtuOf(seed: PlantSeed, now: Date): Rtu {
  const today = dayLogs(seed, now, now).filter((l) => l.result === "success");
  // 실시간 모니터링(MON-007)과 같이 오늘 받은 주기통신으로 판정한다.
  const comm = commStatus(
    today.map((l) => new Date(l.at)),
    now,
  );
  let last = today.at(-1)?.at ?? null;
  for (let k = 1; !last && k < RTU_LOG_RETENTION_DAYS; k++) {
    last =
      dayLogs(seed, addDays(now, -k), now)
        .filter((l) => l.result === "success")
        .at(-1)?.at ?? null;
  }
  return {
    id: rtuIdOf(seed.id),
    name: rtuName(PLANTS.indexOf(seed) + 1),
    plantId: seed.id,
    plantName: seed.name,
    commStatus: comm,
    lastReceivedAt: last,
    deviceCount: seed.inverterCount + 1,
  };
}

export const rtuSeed = (rtuId: string) =>
  PLANTS.find((p) => rtuIdOf(p.id) === rtuId);
