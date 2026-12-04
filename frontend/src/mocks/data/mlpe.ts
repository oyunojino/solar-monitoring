/**
 * 가상 MLPE (MLPE-001 ~ 007). 일부 발전소만 모듈 단위 계측기를 단 것으로 한다.
 * 모듈 출력은 발전소 일사량 시뮬레이션에 비례하고(정격 550 W), 일부 모듈은 그늘로 출력이 낮다.
 * 실발전량은 누적 전력량계 차이로, 계측기마다 날마다 작은 오차(±1.5%)가 있어 발전량(출력 적분)과 조금 다르다.
 */
import type {
  MlpeHistory,
  MlpeLayout,
  MlpeModule,
  MlpePlant,
  MlpeRealtime,
  MlpeTrend,
  MlpeTrendPoint,
  MlpeTrendUnit,
  MlpeZone,
} from "@/api/types";
import { layoutOf, type MlpeDraft } from "@/domain/mlpe/edit";
import {
  integrateEnergyKwh,
  meterDeltaKwh,
  moduleName,
} from "@/domain/mlpe/rules";
import {
  checkPeriod,
  parsePeriod,
  type PeriodCheck,
  periodKey,
  periodUntil,
} from "@/domain/monitoring/period";
import { bucketStarts } from "./history";
import { type PlantSeed, PLANTS } from "./plants";
import {
  dayIndex,
  daySlots,
  hashOf,
  INTERVAL_MIN,
  mix,
  plantModel,
  startOfDay,
} from "./sim";

export const MODULE_RATED_W = 550;
const EFFICIENCY = 0.93;
const SHADE = 0.55;

type ZoneSpec = {
  name: string;
  rows: number;
  cols: number;
  empty?: [number, number][];
  modulesPerString: number;
};
type MlpeSpec = { plantId: string; zones: ZoneSpec[]; shaded: number[] };

/** MLPE 설치 발전소 */
const SPECS: MlpeSpec[] = [
  {
    plantId: "p-haessal2",
    zones: [
      { name: "A구역", rows: 3, cols: 8, modulesPerString: 8 },
      { name: "B구역", rows: 3, cols: 8, modulesPerString: 8 },
    ],
    shaded: [7, 15, 40],
  },
  {
    plantId: "p-gangbyeon",
    zones: [
      { name: "A구역", rows: 2, cols: 10, modulesPerString: 10 },
      { name: "B구역", rows: 3, cols: 6, modulesPerString: 9 },
      {
        name: "C구역",
        rows: 2,
        cols: 6,
        empty: [
          [1, 4],
          [1, 5],
        ],
        modulesPerString: 10,
      },
    ],
    shaded: [3, 26, 44],
  },
];

type Built = {
  seed: PlantSeed;
  layout: MlpeLayout;
  factors: number[];
  /** 모듈별 계측기 오차·순간 최대 해시(슬롯마다 문자열 해시를 만들지 않는다) */
  meterHash: number[];
  peakHash: number[];
};
const built = new Map<string, Built>();
/** 관리자가 편집해 저장한 구성(EDIT-002). 새로고침하면 처음 구성으로 돌아간다. */
const saved = new Map<string, MlpeLayout>();

/** 처음 구성: 구역마다 행 우선으로 모듈을 놓고 정해진 개수씩 스트링으로 묶는다. */
function specLayout(spec: MlpeSpec): MlpeLayout {
  const zones: MlpeZone[] = [];
  const modules: MlpeModule[] = [];
  let no = 0;
  let stringNo = 0;
  spec.zones.forEach((z, zi) => {
    const zoneId = `z${zi + 1}`;
    zones.push({ id: zoneId, name: z.name, rows: z.rows, cols: z.cols });
    let inString = z.modulesPerString;
    for (let r = 0; r < z.rows; r++) {
      for (let c = 0; c < z.cols; c++) {
        if (z.empty?.some(([er, ec]) => er === r && ec === c)) continue;
        if (inString === z.modulesPerString) {
          stringNo++;
          inString = 0;
        }
        inString++;
        no++;
        modules.push({
          id: moduleName(no),
          no,
          zoneId,
          row: r,
          col: c,
          stringNo,
          order: inString,
        });
      }
    }
  });
  return {
    plantId: spec.plantId,
    ratedW: MODULE_RATED_W,
    stringCount: stringNo,
    zones,
    modules,
  };
}

/** 저장된 구성(편집 결과) 또는 처음 구성. 모듈이 없을 수도 있다. */
export function mlpeLayoutOf(plantId: string): MlpeLayout | null {
  const spec = SPECS.find((s) => s.plantId === plantId);
  return saved.get(plantId) ?? (spec ? specLayout(spec) : null);
}

function build(plantId: string): Built | null {
  const cached = built.get(plantId);
  if (cached) return cached;
  const seed = PLANTS.find((p) => p.id === plantId);
  const layout = mlpeLayoutOf(plantId);
  if (!seed || !layout?.modules.length) return null;
  const shaded = SPECS.find((s) => s.plantId === plantId)?.shaded ?? [];
  const { modules } = layout;
  // W per (W/m²): 정격 × 효율 × 개체 차이(±4%) × 그늘
  const factors = modules.map((m) => {
    const spread = 1 + (mix(hashOf(`${plantId}-${m.id}`), 1, 3) - 0.5) * 0.08;
    return (
      (MODULE_RATED_W / 1000) *
      EFFICIENCY *
      spread *
      (shaded.includes(m.no) ? SHADE : 1)
    );
  });
  const result: Built = {
    meterHash: modules.map((m) => hashOf(`${plantId}-${m.id}-m`)),
    peakHash: modules.map((m) => hashOf(`${plantId}-${m.id}-p`)),
    seed,
    layout,
    factors,
  };
  built.set(plantId, result);
  return result;
}

/** 모듈이 하나 이상 연결된 MLPE 발전소 */
export const isMlpePlant = (plantId: string) => build(plantId) !== null;
export const mlpeOf = (plantId: string) => build(plantId);

/** 발전소 정보나 구성이 바뀌면 계산을 다시 한다. */
export function forgetMlpe(plantId: string) {
  built.delete(plantId);
  for (const key of dayCache.keys())
    if (key.startsWith(`${plantId}|`)) dayCache.delete(key);
}

/** 편집한 구성을 저장한다(EDIT-002). 검사는 호출하는 쪽에서 한다. */
export function saveMlpeLayout(plantId: string, draft: MlpeDraft): MlpeLayout {
  const layout: MlpeLayout = {
    plantId,
    ratedW: MODULE_RATED_W,
    ...layoutOf(draft),
  };
  saved.set(plantId, layout);
  forgetMlpe(plantId);
  return layout;
}

export function resetMlpe() {
  saved.clear();
  built.clear();
  dayCache.clear();
}

export function mlpePlant(plantId: string): MlpePlant | null {
  const b = mlpeOf(plantId);
  if (!b) return null;
  return {
    id: b.seed.id,
    name: b.seed.name,
    capacityKw: b.seed.capacityKw,
    installedOn: b.seed.installedOn,
    moduleCount: b.layout.modules.length,
    zoneCount: b.layout.zones.length,
  };
}

/* ---------- 5분 계측 ---------- */

type DaySlot = { slotMs: number; irr: number };

/** 하루(untilMs까지 받은) 슬롯의 일사량. 정전이면 0 */
function slotsOf(
  seed: PlantSeed,
  day: Date,
  untilMs: number,
  nowMs: number,
): DaySlot[] {
  const out: DaySlot[] = [];
  for (const s of daySlots(plantModel(seed), day, untilMs, nowMs)) {
    // 발전소 수신이 멈춘 슬롯(시뮬레이터 정지·지연)은 모듈 계측도 없다.
    if (s.outputs.length && s.outputs.every((o) => o === null)) continue;
    out.push({
      slotMs: s.slotMs,
      irr: s.outage ? 0 : Math.max(0, s.irradianceWm2),
    });
  }
  return out;
}

/** 계측기 오차(모듈·날짜마다) */
const meterError = (b: Built, k: number, dayMs: number) =>
  1 + (mix(b.meterHash[k], dayIndex(new Date(dayMs)), 5) - 0.5) * 0.03;

/** 순간 최대출력: 5분 계측값보다 조금 높다 */
const peakFactor = (b: Built, k: number, slotMs: number) =>
  1 + 0.03 * mix(b.peakHash[k], Math.floor(slotMs / 300_000) % 100_000, 9);

type Acc = { energyKwh: number; actualKwh: number; maxW: number };

/** 슬롯 묶음의 모듈 k 집계 */
function accumulate(
  b: Built,
  k: number,
  slots: readonly DaySlot[],
  meterBaseWh: number,
): Acc {
  const powers = slots.map((s) => b.factors[k] * s.irr);
  const energyKwh = integrateEnergyKwh(powers, INTERVAL_MIN);
  const err = slots.length
    ? meterError(b, k, startOfDay(new Date(slots[0].slotMs)).getTime())
    : 1;
  const actualKwh = meterDeltaKwh(
    meterBaseWh,
    meterBaseWh + energyKwh * 1000 * err,
  );
  const maxW = Math.max(
    0,
    ...slots.map((s, i) => powers[i] * peakFactor(b, k, s.slotMs)),
  );
  return { energyKwh, actualKwh, maxW };
}

/** 하루 집계 캐시(지난 날짜만) */
const dayCache = new Map<string, Acc[]>();
function dayAcc(b: Built, day: Date, now: Date): Acc[] {
  const dayStart = startOfDay(day);
  const done = dayStart.getTime() + 86_400_000 + 60_000 <= now.getTime();
  const key = `${b.seed.id}|${dayStart.getTime()}`;
  if (done && dayCache.has(key)) return dayCache.get(key)!;
  const slots = slotsOf(b.seed, dayStart, now.getTime(), now.getTime());
  const acc = b.layout.modules.map((_, k) => accumulate(b, k, slots, 0));
  if (done) dayCache.set(key, acc);
  return acc;
}

/* ---------- 실시간 ---------- */

export function mlpeRealtime(plantId: string, now: Date): MlpeRealtime | null {
  const b = mlpeOf(plantId);
  if (!b) return null;
  const nowMs = now.getTime();
  const slots = slotsOf(b.seed, now, nowMs, nowMs);
  const last = slots.at(-1);
  const today = dayAcc(b, now, now);
  return {
    plantId,
    measuredAt: last ? new Date(last.slotMs).toISOString() : null,
    modules: b.layout.modules.map((m, k) => ({
      id: m.id,
      powerW: last ? b.factors[k] * last.irr : 0,
      todayKwh: today[k].actualKwh,
    })),
  };
}

/* ---------- 이력 ---------- */

export type MlpeHistoryResult = MlpeHistory | Exclude<PeriodCheck, "ok">;

const daysIn = (start: Date, end: Date, untilMs: number) => {
  const days: Date[] = [];
  for (
    let d = start;
    d < end && d.getTime() < untilMs;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    days.push(d);
  }
  return days;
};

export function mlpeHistory(
  plantId: string,
  unit: MlpeHistory["unit"],
  key: string,
  now: Date,
): MlpeHistoryResult | null {
  const b = mlpeOf(plantId);
  if (!b) return null;
  const model = plantModel(b.seed);
  const period = parsePeriod(unit, key);
  const check = checkPeriod(period, model.installedOn, now);
  if (check !== "ok") return check;
  const { inProgress } = periodUntil(period!, now);
  const totals = b.layout.modules.map(() => 0);
  for (const day of daysIn(period!.start, period!.end, now.getTime())) {
    if (day < model.installedOn) continue;
    dayAcc(b, day, now).forEach((a, k) => (totals[k] += a.actualKwh));
  }
  return {
    plantId,
    unit,
    key: period!.key,
    inProgress,
    modules: b.layout.modules.map((m, k) => ({
      id: m.id,
      energyKwh: totals[k],
    })),
  };
}

/* ---------- 모듈 상세 추이 ---------- */

export type MlpeTrendResult =
  MlpeTrend | Exclude<PeriodCheck, "ok"> | "module_not_found";

export function mlpeTrend(
  plantId: string,
  moduleId: string,
  unit: MlpeTrendUnit,
  key: string,
  now: Date,
): MlpeTrendResult | null {
  const b = mlpeOf(plantId);
  if (!b) return null;
  const k = b.layout.modules.findIndex((m) => m.id === moduleId);
  if (k < 0) return "module_not_found";
  const nowMs = now.getTime();
  const model = plantModel(b.seed);

  if (unit === "realtime") {
    // 오늘 0시부터 5분 간격
    const slots = slotsOf(b.seed, now, nowMs, nowMs);
    const points: MlpeTrendPoint[] = slots.map((s) => {
      const a = accumulate(b, k, [s], 0);
      return {
        start: new Date(s.slotMs - INTERVAL_MIN * 60_000).toISOString(),
        actualKwh: a.actualKwh,
        energyKwh: a.energyKwh,
        maxW: a.maxW,
      };
    });
    return { plantId, moduleId, unit, key: periodKey("day", now), points };
  }

  const period = parsePeriod(unit, key);
  const check = checkPeriod(period, model.installedOn, now);
  if (check !== "ok") return check;
  const { start, end } = period!;
  const { until } = periodUntil(period!, now);
  const untilMs = until.getTime();
  const daySlotsCache = new Map<number, DaySlot[]>();
  const slotsOfDay = (d: Date) => {
    const t = startOfDay(d).getTime();
    if (!daySlotsCache.has(t))
      daySlotsCache.set(t, slotsOf(b.seed, d, nowMs, nowMs));
    return daySlotsCache.get(t)!;
  };

  const starts = bucketStarts(unit, start, end);
  const points: MlpeTrendPoint[] = starts.map((bStart, i) => {
    const bEnd = starts[i + 1] ?? end;
    const future = bStart.getTime() >= untilMs;
    const beforeInstall = bEnd <= model.installedOn;
    if (future || beforeInstall) {
      return {
        start: bStart.toISOString(),
        actualKwh: null,
        energyKwh: null,
        maxW: null,
      };
    }
    let acc: Acc;
    if (unit === "day") {
      // 구간 끝 시각으로 시간대를 나눈다(10:00 슬롯 = 09:55~10:00, 9시 구간)
      const slots = slotsOfDay(bStart).filter(
        (s) => s.slotMs > bStart.getTime() && s.slotMs <= bEnd.getTime(),
      );
      acc = accumulate(b, k, slots, 0);
    } else {
      acc = { energyKwh: 0, actualKwh: 0, maxW: 0 };
      for (const day of daysIn(bStart, bEnd, untilMs)) {
        if (day < model.installedOn) continue;
        const a = dayAcc(b, day, now)[k];
        acc.energyKwh += a.energyKwh;
        acc.actualKwh += a.actualKwh;
        acc.maxW = Math.max(acc.maxW, a.maxW);
      }
    }
    return { start: bStart.toISOString(), ...acc };
  });
  return { plantId, moduleId, unit, key: period!.key, points };
}
