/**
 * 가상 발전 모델. 인버터 5분 출력을 일사 곡선, 계절, 날짜별 날씨로 만든다.
 * 같은 발전소·인버터·시각이면 항상 같은 값이라 실시간 화면, 기간 조회, 누적발전량이 서로 맞는다.
 */
import { isCountedInterval } from "@/domain/monitoring/rules";
import {
  addAvailabilitySlot,
  type AvailabilityCount,
} from "@/domain/monitoring/period";
import { WEATHER_FACTOR } from "@/domain/simulator/rules";
import { controlEffects, outputLimitAt } from "./controlEffects";
import {
  activeInjections,
  injectionsOf,
  isStoppedAt,
  simStops,
  weatherAt,
} from "./simState";
import type { PlantSeed } from "./plants";

export const INTERVAL_MIN = 5;
const INTERVAL_MS = INTERVAL_MIN * 60_000;
/** 주기통신 수신 지연(초) */
export const RECEIVE_DELAY_SEC = 12;
const RECEIVE_DELAY_MS = RECEIVE_DELAY_SEC * 1000;
const SLOTS_PER_DAY = (24 * 60) / INTERVAL_MIN;
const DAY_MS = 86_400_000;

/* ---------- 기본 곡선과 해시 ---------- */

const SUNRISE_H = 6;
const DAYLIGHT_H = 13;

export const hourOf = (d: Date) =>
  d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;

/** 일사 곡선(가상): 06시~19시 사인 곡선 */
export function sunFactor(hour: number): number {
  if (hour <= SUNRISE_H || hour >= SUNRISE_H + DAYLIGHT_H) return 0;
  return Math.sin((Math.PI * (hour - SUNRISE_H)) / DAYLIGHT_H);
}

export function hashOf(seed: string): number {
  return [...seed].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9973, 7);
}

/** 정수 세 개로 만드는 0~1 난수. 같은 입력이면 같은 값 */
export function mix(a: number, b: number, c: number): number {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35) ^
    Math.imul((c + 0x165667b1) | 0, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** 분 단위로 조금씩 흔들리는 값(구름 흉내). 같은 시각·대상이면 같은 값이다. */
export function wiggle(seed: string, d: Date, amount = 0.04): number {
  const minute = d.getHours() * 60 + d.getMinutes();
  return 1 + amount * Math.sin(minute * 0.7 + hashOf(seed));
}

const wiggleTable = (hash: number, amount = 0.04) =>
  Float64Array.from(
    { length: SLOTS_PER_DAY + 1 },
    (_, s) => 1 + amount * Math.sin(((s * INTERVAL_MIN) % 1440) * 0.7 + hash),
  );

/** 슬롯 s(0~288)의 시각 = 그날 0시 + 5분 × s */
const SUN = Float64Array.from({ length: SLOTS_PER_DAY + 1 }, (_, s) =>
  sunFactor((s * INTERVAL_MIN) / 60),
);

/* ---------- 날짜별 계수 ---------- */

export const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const dayIndex = (d: Date) =>
  Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

/** 계절 계수: 5월 중순이 가장 크고 12월 말이 가장 작다. */
function season(d: Date): number {
  const doy = dayIndex(d) - dayIndex(new Date(d.getFullYear(), 0, 1)) + 1;
  return 0.75 + 0.25 * Math.cos((2 * Math.PI * (doy - 135)) / 365);
}

/** 날짜별 날씨 계수(발전소마다 다름). 비 0.3~0.45, 흐림 0.6~0.75, 구름 0.8~0.9, 맑음 0.92~1 */
function dayWeatherFactor(plantHash: number, d: Date): number {
  const r = mix(plantHash, dayIndex(d), 17);
  if (r < 0.12) return 0.3 + r * 1.25;
  if (r < 0.3) return 0.6 + (r - 0.12) * 0.83;
  if (r < 0.5) return 0.8 + (r - 0.3) * 0.5;
  return 0.92 + (r - 0.5) * 0.16;
}

export type WeatherKind = "맑음" | "구름많음" | "흐림" | "비";

export function weatherKind(factor: number): WeatherKind {
  if (factor < 0.5) return "비";
  if (factor < 0.78) return "흐림";
  if (factor < 0.91) return "구름많음";
  return "맑음";
}

/* ---------- 발전소 모델 ---------- */

type InverterModel = {
  n: number;
  id: string;
  hash: number;
  capacityKw: number;
  derate: number;
  /** 5분 구간이 멈출(트립) 확률 */
  tripRate: number;
  wiggle: Float64Array;
};

export type PlantModel = {
  seed: PlantSeed;
  hash: number;
  installedOn: Date;
  inverters: InverterModel[];
  irradianceWiggle: Float64Array;
  /** 지난 날짜의 인버터별 일 발전량 캐시: 설치일부터 일수 × 인버터 */
  dailyCache: Map<number, Float64Array>;
};

const models = new Map<string, PlantModel>();

/** 발전소 정보(용량, 준공일)가 바뀌면 모델을 다시 만든다. */
export const forgetPlantModel = (plantId: string) => models.delete(plantId);

export function plantModel(seed: PlantSeed): PlantModel {
  let model = models.get(seed.id);
  if (model) return model;
  const [y, m, d] = seed.installedOn.split("-").map(Number);
  model = {
    seed,
    hash: hashOf(seed.id),
    installedOn: new Date(y, m - 1, d),
    inverters: Array.from({ length: seed.inverterCount }, (_, i) => {
      const n = i + 1;
      const id = `${seed.id}-inv${n}`;
      const condition = seed.inverterConditions?.find((c) => c.inverter === n);
      const derated = condition?.kind === "derated";
      return {
        n,
        id,
        hash: hashOf(id),
        capacityKw: seed.capacityKw / seed.inverterCount,
        derate: derated ? condition.factor : 1,
        tripRate: derated ? 0.06 : 0.004 + (hashOf(id) % 7) / 1000,
        wiggle: wiggleTable(hashOf(id)),
      };
    }),
    irradianceWiggle: wiggleTable(hashOf(`${seed.id}irr`)),
    dailyCache: new Map(),
  };
  models.set(seed.id, model);
  return model;
}

/** 이상 상황(조회 시각 기준 상대 시간) */
function conditionTimes(model: PlantModel, inv: InverterModel, nowMs: number) {
  const { seed } = model;
  const own = seed.inverterConditions?.find((c) => c.inverter === inv.n);
  const commLostAtMs =
    seed.condition?.kind === "comm_lost"
      ? nowMs - seed.condition.sinceMinutesAgo * 60_000
      : own?.kind === "comm_lost"
        ? nowMs - own.sinceMinutesAgo * 60_000
        : Infinity;
  const outageAtMs =
    seed.condition?.kind === "outage"
      ? nowMs - seed.condition.sinceMinutesAgo * 60_000
      : Infinity;
  return { commLostAtMs, outageAtMs };
}

export type Slot = {
  /** 슬롯 시각(구간 끝) */
  slotMs: number;
  /** 수신 시각 */
  atMs: number;
  /** 구간 시작 시각의 시(0~23) */
  hour: number;
  sun: number;
  irradianceWm2: number;
  /** 인버터별 출력. 통신 두절로 받지 못했으면 null */
  outputs: (number | null)[];
  outage: boolean;
};

/**
 * 하루치 5분 슬롯을 차례로 만든다. 구간이 untilMs 이후에 끝나거나 조회 시각까지 수신하지 못한 슬롯은 만들지 않는다.
 * onlyDaylight면 일사가 없는 슬롯은 건너뛴다(집계용).
 */
export function* daySlots(
  model: PlantModel,
  day: Date,
  untilMs: number,
  nowMs: number,
  onlyDaylight = false,
): Generator<Slot> {
  const dayStart = startOfDay(day);
  if (dayStart < model.installedOn) return;
  const dayStartMs = dayStart.getTime();
  const factor = season(dayStart) * dayWeatherFactor(model.hash, dayStart);
  const idx = dayIndex(dayStart);
  const times = model.inverters.map((inv) => conditionTimes(model, inv, nowMs));
  const { performance } = model.seed;
  const effects = controlEffects();
  const invEffects = model.inverters.map((inv) => effects.get(inv.id));
  // 시뮬레이터: 정지, 날씨 고정, 이상 상황 주입 (SIM-001 ~ 003)
  const plantId = model.seed.id;
  const hasStops = simStops(plantId).length > 0;
  const hasInjections = injectionsOf(plantId).length > 0;
  const seasonOf = season(dayStart);

  for (let s = 1; s <= SLOTS_PER_DAY; s++) {
    const slotMs = dayStartMs + s * INTERVAL_MS;
    const atMs = slotMs + RECEIVE_DELAY_MS;
    if (slotMs > untilMs || atMs > nowMs) return;
    const sun = SUN[s];
    if (onlyDaylight && sun === 0) continue;
    // 인버터가 없는 발전소(새로 등록, 설비 미연결)는 정전 판정도 없다.
    const outage = slotMs > (times[0]?.outageAtMs ?? Infinity);
    const fixed = weatherAt(plantId, slotMs);
    const f = fixed ? seasonOf * WEATHER_FACTOR[fixed] : factor;
    // 정지 중이면 받지 못한다. 지연은 끝나기 전까지 받지 못하고, 끝나면 밀린 데이터를 받는다.
    const stopped = hasStops && isStoppedAt(plantId, atMs);
    const active = hasInjections ? activeInjections(plantId, slotMs) : [];
    const waiting = (n: number | "rtu") =>
      active.some(
        (j) =>
          j.type === "delay" &&
          nowMs < j.endMs &&
          (j.target.kind === "rtu" || (n !== "rtu" && j.target.inverter === n)),
      );
    const rtuWaiting = waiting("rtu");
    const outputs = model.inverters.map((inv, i) => {
      if (atMs > times[i].commLostAtMs) return null;
      if (stopped || rtuWaiting || waiting(inv.n)) return null;
      if (outage || sun === 0) return 0;
      // 장애 주입: 통신은 되지만 출력이 없다.
      if (
        active.some(
          (j) =>
            j.type === "fault" &&
            j.target.kind === "inverter" &&
            j.target.inverter === inv.n,
        )
      )
        return 0;
      if (mix(inv.hash, idx, s) < inv.tripRate) return 0;
      const raw =
        inv.capacityKw * performance * inv.derate * f * sun * inv.wiggle[s];
      // 유효전력 제한(제어)은 출력 상한이다.
      return invEffects[i]
        ? Math.min(raw, inv.capacityKw * outputLimitAt(invEffects[i], slotMs))
        : raw;
    });
    yield {
      slotMs,
      atMs,
      hour: Math.floor(((s - 1) * INTERVAL_MIN) / 60),
      sun,
      irradianceWm2: 1000 * 0.85 * f * sun * model.irradianceWiggle[s],
      outputs,
      outage,
    };
  }
}

/** 날씨 계수와 계절을 반영한 현재 일사량 */
export function irradianceAt(model: PlantModel, at: Date): number {
  const fixed = weatherAt(model.seed.id, at.getTime());
  const factor =
    season(at) *
    (fixed ? WEATHER_FACTOR[fixed] : dayWeatherFactor(model.hash, at));
  return (
    1000 *
    0.85 *
    factor *
    sunFactor(hourOf(at)) *
    wiggle(`${model.seed.id}irr`, at)
  );
}

export const dayWeather = (model: PlantModel, at: Date) =>
  weatherAt(model.seed.id, at.getTime()) ??
  weatherKind(dayWeatherFactor(model.hash, at));

/* ---------- 하루 집계 ---------- */

export type InverterDay = {
  energyKwh: number;
  maxKw: number;
  maxAtMs: number | null;
  availability: AvailabilityCount;
};

export type DayAggregate = {
  energyKwh: number;
  hourlyKwh: number[];
  maxKw: number;
  maxAtMs: number | null;
  inverters: InverterDay[];
};

/** 하루(또는 untilMs까지 끝난 구간) 집계. 5분 구간 0.1kWh 이상만 원값으로 더한다 (MON-010). */
export function aggregateDay(
  model: PlantModel,
  day: Date,
  untilMs: number,
  nowMs: number,
): DayAggregate {
  const hourlyKwh = Array.from({ length: 24 }, () => 0);
  const inverters: InverterDay[] = model.inverters.map(() => ({
    energyKwh: 0,
    maxKw: 0,
    maxAtMs: null,
    availability: { possible: 0, running: 0 },
  }));
  let energyKwh = 0;
  let maxKw = 0;
  let maxAtMs: number | null = null;

  for (const slot of daySlots(model, day, untilMs, nowMs, true)) {
    let sum = 0;
    let received = false;
    slot.outputs.forEach((out, i) => {
      const inv = inverters[i];
      if (out === null) return;
      received = true;
      sum += out;
      const kwh = (out * INTERVAL_MIN) / 60;
      if (isCountedInterval(kwh)) {
        inv.energyKwh += kwh;
        hourlyKwh[slot.hour] += kwh;
        energyKwh += kwh;
      }
      if (inv.maxAtMs === null ? out > 0 : out > inv.maxKw) {
        inv.maxKw = out;
        inv.maxAtMs = slot.atMs;
      }
      addAvailabilitySlot(inv.availability, {
        irradianceWm2: slot.irradianceWm2,
        running: out > 0,
        commOk: true,
      });
    });
    if (received && (maxAtMs === null ? sum > 0 : sum > maxKw)) {
      maxKw = sum;
      maxAtMs = slot.atMs;
    }
  }
  return { energyKwh, hourlyKwh, maxKw, maxAtMs, inverters };
}

const nextDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

/** 인버터별 일 발전량. 다 받은 날짜는 캐시한다. */
function dailyInverterEnergy(
  model: PlantModel,
  day: Date,
  nowMs: number,
): Float64Array {
  const dayStart = startOfDay(day);
  const endMs = nextDay(dayStart).getTime();
  const complete = endMs + RECEIVE_DELAY_MS <= nowMs;
  const key = dayIndex(dayStart);
  const cached = complete ? model.dailyCache.get(key) : undefined;
  if (cached) return cached;
  const agg = aggregateDay(model, dayStart, endMs, nowMs);
  const energies = Float64Array.from(agg.inverters, (i) => i.energyKwh);
  if (complete) model.dailyCache.set(key, energies);
  return energies;
}

/** 설치 이후 untilMs까지 인버터별 누적발전량 (MON-017, PMON-002) */
export function cumulativeEnergy(
  model: PlantModel,
  untilMs: number,
  nowMs: number,
): number[] {
  const totals = model.inverters.map(() => 0);
  for (
    let d = new Date(model.installedOn);
    d.getTime() < untilMs;
    d = nextDay(d)
  ) {
    const energies =
      nextDay(d).getTime() <= untilMs
        ? dailyInverterEnergy(model, d, nowMs)
        : aggregateDay(model, d, untilMs, nowMs).inverters.map(
            (i) => i.energyKwh,
          );
    energies.forEach((e, i) => (totals[i] += e));
  }
  return totals;
}

export { nextDay };
