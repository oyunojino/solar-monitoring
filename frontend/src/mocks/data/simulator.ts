/**
 * 시뮬레이터 가짜 API (SIM-001 ~ 003). 관리자만, 고른 사업자의 발전소만.
 */
import type {
  Me,
  SimInjectionInput,
  SimInjectionRecord,
  SimPlant,
  SimulatorStatus,
} from "@/api/types";
import { rtuName } from "@/domain/equipment/rtu";
import {
  checkDuration,
  DATA_INTERVAL_SEC,
  injectionStatus,
  SIM_WEATHERS,
  type SimWeather,
  targetName,
  typesFor,
} from "@/domain/simulator/rules";
import { db } from "./db";
import { PLANTS, type PlantSeed } from "./plants";
import {
  addInjection,
  allInjections,
  currentWeather,
  runState,
  type SimInjection,
  setSimWeather,
  startSim,
  stopSim,
} from "./simState";

type Denied = "forbidden" | "not_found";

const rtuOfSeed = (seed: PlantSeed) => rtuName(PLANTS.indexOf(seed) + 1);

function simPlant(seed: PlantSeed): SimPlant {
  const run = runState(seed.id);
  return {
    plantId: seed.id,
    plantName: seed.name,
    running: run.running,
    since: run.sinceMs === null ? null : new Date(run.sinceMs).toISOString(),
    weather: currentWeather(seed.id),
    inverterCount: seed.inverterCount,
    rtuName: rtuOfSeed(seed),
  };
}

function record(j: SimInjection, nowMs: number): SimInjectionRecord {
  const seed = PLANTS.find((p) => p.id === j.plantId)!;
  return {
    id: j.id,
    plantId: j.plantId,
    plantName: seed.name,
    target: j.target,
    targetName: targetName(j.target, rtuOfSeed(seed)),
    type: j.type,
    startedAt: new Date(j.startMs).toISOString(),
    endsAt: new Date(j.endMs).toISOString(),
    status: injectionStatus(j.endMs, nowMs),
    requestedBy: j.requestedBy,
  };
}

/** 관리자이고 볼 수 있는 발전소 */
function target(me: Me, plantId: string): PlantSeed | Denied {
  if (me.role !== "admin") return "forbidden";
  const seed = PLANTS.find((p) => p.id === plantId);
  if (!seed) return "not_found";
  return db.visiblePlantIds(me, seed.businessId)?.has(plantId)
    ? seed
    : "forbidden";
}

function scope(me: Me, businessId: string): Set<string> | "forbidden" {
  if (me.role !== "admin") return "forbidden";
  return db.visiblePlantIds(me, businessId) ?? "forbidden";
}

export type InjectError = {
  error: "invalid" | "not_running" | "busy";
  message: string;
};

export const simulator = {
  /** 상태 (SIM-001, 003): 사업자의 발전소, 이름순 */
  status(me: Me, businessId: string): SimulatorStatus | "forbidden" {
    const ids = scope(me, businessId);
    if (ids === "forbidden") return ids;
    return {
      intervalSec: DATA_INTERVAL_SEC,
      plants: PLANTS.filter((p) => ids.has(p.id))
        .sort((a, b) => a.name.localeCompare(b.name, "ko"))
        .map(simPlant),
    };
  },

  /** 날씨 조건 (SIM-001): 바꾼 시각 이후에 반영 */
  setWeather(
    me: Me,
    plantId: string,
    weather: unknown,
    now = new Date(),
  ): SimPlant | Denied | "invalid" {
    const seed = target(me, plantId);
    if (typeof seed === "string") return seed;
    if (!SIM_WEATHERS.includes(weather as SimWeather)) return "invalid";
    if (currentWeather(plantId) !== weather)
      setSimWeather(plantId, weather as SimWeather, now.getTime());
    return simPlant(seed);
  },

  /** 시작·정지 (SIM-003) */
  setRunning(
    me: Me,
    plantId: string,
    running: boolean,
    now = new Date(),
  ): SimPlant | Denied {
    const seed = target(me, plantId);
    if (typeof seed === "string") return seed;
    if (running) startSim(plantId, now.getTime());
    else stopSim(plantId, now.getTime());
    return simPlant(seed);
  },

  /** 주입 이력 (SIM-002): 사업자의 발전소, 최신순 */
  injections(
    me: Me,
    businessId: string,
    now = new Date(),
  ): SimInjectionRecord[] | "forbidden" {
    const ids = scope(me, businessId);
    if (ids === "forbidden") return ids;
    return allInjections()
      .filter((j) => ids.has(j.plantId))
      .map((j) => record(j, now.getTime()))
      .sort(
        (a, b) =>
          b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id),
      );
  },

  /** 이상 상황 주입 (SIM-002). 정지 중이거나 같은 대상에 진행 중인 주입이 있으면 거절 */
  inject(
    me: Me,
    input: Partial<SimInjectionInput> | null,
    now = new Date(),
  ): SimInjectionRecord | Denied | InjectError {
    const seed = target(me, input?.plantId ?? "");
    if (typeof seed === "string") return seed;
    const t = input?.target;
    const validTarget =
      t?.kind === "rtu" ||
      (t?.kind === "inverter" &&
        Number.isInteger(t.inverter) &&
        t.inverter >= 1 &&
        t.inverter <= seed.inverterCount);
    if (!t || !validTarget)
      return { error: "invalid", message: "주입 대상을 고르세요." };
    if (!input?.type || !typesFor(t).includes(input.type))
      return { error: "invalid", message: "대상에 맞는 유형을 고르세요." };
    const duration = checkDuration(String(input.minutes ?? ""));
    if (!duration.ok) return { error: "invalid", message: duration.error };
    if (!runState(seed.id).running)
      return { error: "not_running", message: "시뮬레이터를 먼저 시작하세요." };
    const nowMs = now.getTime();
    const same = (j: SimInjection) =>
      j.plantId === seed.id &&
      j.target.kind === t.kind &&
      (t.kind === "rtu" ||
        (j.target.kind === "inverter" && j.target.inverter === t.inverter));
    if (allInjections().some((j) => same(j) && nowMs < j.endMs))
      return {
        error: "busy",
        message:
          "이 대상에 진행 중인 주입이 있습니다. 끝난 뒤 다시 시도하세요.",
      };
    const j = addInjection({
      plantId: seed.id,
      target:
        t.kind === "rtu"
          ? { kind: "rtu" }
          : { kind: "inverter", inverter: t.inverter },
      type: input.type,
      startMs: nowMs,
      endMs: nowMs + duration.minutes * 60_000,
      requestedBy: me.name,
    });
    return record(j, nowMs);
  },
};
