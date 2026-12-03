import type {
  Alarm,
  AlarmType,
  InverterRealtime,
  PlantRealtime,
  PlantSnapshot,
  VoltageType,
  Weather,
} from "@/api/types";
import {
  averageVoltage,
  commStatus,
  generationHours,
  gridStatus,
  hourlyEnergy,
  inverterStatus,
  maxWithFirstTime,
  operationStatus,
  sumCountedEnergy,
  totalCurrent,
  type PhaseValues,
} from "@/domain/monitoring/rules";
import { ALARM_LEVEL_BY_TYPE } from "@/features/alarm/rules";
import { utilizationPercent } from "@/features/dashboard/rules";

/* ========================================================================
 * 가상 발전소. 이름, 위치, 용량, 계측값 모두 지어낸 값이다.
 * 인버터마다 5분 주기 계측값을 일사 곡선으로 만들고, 대시보드와 실시간 화면이 같은 값을 쓴다.
 * ===================================================================== */

type InverterCondition =
  | { inverter: number; kind: "derated"; factor: number }
  | { inverter: number; kind: "comm_lost"; sinceMinutesAgo: number };

export type PlantSeed = {
  id: string;
  businessId: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  capacityKw: number;
  inverterCount: number;
  voltageType: VoltageType;
  /** 정격 대비 평균 발전 성능(일사·손실 반영) */
  performance: number;
  /** 설치 후 운전 연수(누적발전량 계산용) */
  years: number;
  /** 발전소 단위 이상 상황 */
  condition?:
    | { kind: "outage"; sinceMinutesAgo: number }
    | { kind: "comm_lost"; sinceMinutesAgo: number };
  inverterConditions?: InverterCondition[];
};

export const PLANTS: PlantSeed[] = [
  {
    id: "p-haessal1",
    businessId: "biz-gaon",
    name: "햇살1발전소",
    region: "전남 해남군",
    latitude: 34.57,
    longitude: 126.6,
    capacityKw: 998,
    inverterCount: 10,
    voltageType: "line",
    performance: 0.46,
    years: 4,
    inverterConditions: [{ inverter: 4, kind: "derated", factor: 0.65 }],
  },
  {
    id: "p-haessal2",
    businessId: "biz-gaon",
    name: "햇살2발전소",
    region: "전북 김제시",
    latitude: 35.8,
    longitude: 126.88,
    capacityKw: 499.5,
    inverterCount: 5,
    voltageType: "line",
    performance: 0.45,
    years: 3,
  },
  {
    id: "p-deulnyeok",
    businessId: "biz-gaon",
    name: "들녘발전소",
    region: "충남 서산시",
    latitude: 36.78,
    longitude: 126.45,
    capacityKw: 1250,
    inverterCount: 10,
    voltageType: "line",
    performance: 0.44,
    years: 5,
    inverterConditions: [
      { inverter: 3, kind: "comm_lost", sinceMinutesAgo: 65 },
    ],
  },
  {
    id: "p-baramgol",
    businessId: "biz-gaon",
    name: "바람골발전소",
    region: "경북 의성군",
    latitude: 36.35,
    longitude: 128.7,
    capacityKw: 750,
    inverterCount: 6,
    voltageType: "line",
    performance: 0.45,
    years: 2,
    condition: { kind: "outage", sinceMinutesAgo: 30 },
  },
  {
    id: "p-noeul",
    businessId: "biz-gaon",
    name: "노을발전소",
    region: "경남 고성군",
    latitude: 34.97,
    longitude: 128.32,
    capacityKw: 998.4,
    inverterCount: 8,
    voltageType: "line",
    performance: 0.47,
    years: 6,
  },
  {
    id: "p-solmaru",
    businessId: "biz-gaon",
    name: "솔마루발전소",
    region: "강원 삼척시",
    latitude: 37.45,
    longitude: 129.17,
    capacityKw: 299,
    inverterCount: 3,
    voltageType: "line",
    performance: 0.43,
    years: 3,
    condition: { kind: "comm_lost", sinceMinutesAgo: 120 },
  },
  {
    id: "p-saebyeok",
    businessId: "biz-gaon",
    name: "새벽발전소",
    region: "경기 이천시",
    latitude: 37.27,
    longitude: 127.44,
    capacityKw: 499,
    inverterCount: 5,
    voltageType: "line",
    performance: 0.44,
    years: 1,
  },
  {
    id: "p-narae1",
    businessId: "biz-narae",
    name: "나래1발전소",
    region: "전남 영암군",
    latitude: 34.8,
    longitude: 126.7,
    capacityKw: 650,
    inverterCount: 5,
    voltageType: "phase",
    performance: 0.46,
    years: 2,
  },
  {
    id: "p-gangbyeon",
    businessId: "biz-narae",
    name: "강변발전소",
    region: "충북 충주시",
    latitude: 36.99,
    longitude: 127.93,
    capacityKw: 420,
    inverterCount: 4,
    voltageType: "line",
    performance: 0.43,
    years: 4,
    inverterConditions: [
      { inverter: 1, kind: "comm_lost", sinceMinutesAgo: 40 },
    ],
  },
  {
    id: "p-pureundeul",
    businessId: "biz-narae",
    name: "푸른들발전소",
    region: "경북 상주시",
    latitude: 36.41,
    longitude: 128.16,
    capacityKw: 880,
    inverterCount: 8,
    voltageType: "line",
    performance: 0.45,
    years: 3,
    inverterConditions: [{ inverter: 2, kind: "derated", factor: 0.7 }],
  },
];

export const inverterName = (n: number) => `INV-${String(n).padStart(2, "0")}`;

/* ---------- 일사 곡선(가상): 06시~19시 사인 곡선 ---------- */

const SUNRISE_H = 6;
const DAYLIGHT_H = 13;
const INTERVAL_MIN = 5;
/** 주기통신 수신 지연(초) */
const RECEIVE_DELAY_SEC = 12;

const hourOf = (d: Date) =>
  d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;

function sunFactor(hour: number): number {
  if (hour <= SUNRISE_H || hour >= SUNRISE_H + DAYLIGHT_H) return 0;
  return Math.sin((Math.PI * (hour - SUNRISE_H)) / DAYLIGHT_H);
}

function hashOf(seed: string): number {
  return [...seed].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9973, 7);
}

/** 분 단위로 조금씩 흔들리는 값(구름 흉내). 같은 시각·대상이면 같은 값이다. */
function wiggle(seed: string, d: Date, amount = 0.04): number {
  const minute = d.getHours() * 60 + d.getMinutes();
  return 1 + amount * Math.sin(minute * 0.7 + hashOf(seed));
}

/* ---------- 5분 계측값 ---------- */

type Reading = {
  /** 수신 시각 */
  at: Date;
  outputKw: number;
  /** 직전 5분 구간 발전량 */
  intervalKwh: number;
  dcCurrentA: number;
  voltage: PhaseValues;
  current: PhaseValues;
  temperatureC: number;
};

type InverterSim = {
  id: string;
  name: string;
  capacityKw: number;
  baseCumulativeKwh: number;
  readings: Reading[];
};

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const minutesAgo = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

function simulateInverter(seed: PlantSeed, n: number, now: Date): InverterSim {
  const name = inverterName(n);
  const id = `${seed.id}-inv${n}`;
  const capacityKw = seed.capacityKw / seed.inverterCount;
  const condition = seed.inverterConditions?.find((c) => c.inverter === n);
  const derate = condition?.kind === "derated" ? condition.factor : 1;
  const commLostAt =
    seed.condition?.kind === "comm_lost"
      ? minutesAgo(now, seed.condition.sinceMinutesAgo)
      : condition?.kind === "comm_lost"
        ? minutesAgo(now, condition.sinceMinutesAgo)
        : null;
  const outageAt =
    seed.condition?.kind === "outage"
      ? minutesAgo(now, seed.condition.sinceMinutesAgo)
      : null;
  const nominalV = seed.voltageType === "line" ? 380 : 220;
  const phases = seed.voltageType === "line" ? Math.sqrt(3) : 3;

  const readings: Reading[] = [];
  for (
    let slot = startOfDay(now).getTime() + INTERVAL_MIN * 60_000;
    slot + RECEIVE_DELAY_SEC * 1000 <= now.getTime();
    slot += INTERVAL_MIN * 60_000
  ) {
    const at = new Date(slot + RECEIVE_DELAY_SEC * 1000);
    if (commLostAt && at > commLostAt) break;
    const slotTime = new Date(slot);
    const sun = sunFactor(hourOf(slotTime));
    const outage = outageAt !== null && slotTime > outageAt;

    const outputKw = outage
      ? 0
      : capacityKw * seed.performance * derate * sun * wiggle(id, slotTime);
    const v = outage ? 0.4 : nominalV * wiggle(`${id}v`, slotTime, 0.006);
    const acPerPhase =
      outputKw > 0 ? (outputKw * 1000) / (phases * v * 0.99) : 0;
    readings.push({
      at,
      outputKw,
      intervalKwh: (outputKw * INTERVAL_MIN) / 60,
      dcCurrentA: outputKw > 0 ? (outputKw * 1000) / 650 : 0,
      voltage: { r: v, s: v * 1.003, t: v * 0.997 },
      current: { r: acPerPhase, s: acPerPhase * 1.01, t: acPerPhase * 0.99 },
      temperatureC:
        4 +
        28 * sun * derate +
        (hashOf(id) % 30) / 10 +
        0.6 * wiggle(`${id}t`, slotTime, 1),
    });
  }

  return {
    id,
    name,
    capacityKw,
    // 인버터마다 운전 이력이 조금씩 다르다.
    baseCumulativeKwh:
      capacityKw * 1150 * seed.years * (0.94 + ((hashOf(id) * 37) % 80) / 1000),
    readings,
  };
}

/* ---------- 가상 알람: 조회 시각 기준 상대 시간 ---------- */

type AlarmSeed = {
  id: string;
  plantId: string;
  inverter?: number;
  type: AlarmType;
  message: string;
  minutesAgo: number;
  acknowledged: boolean;
  resolvedMinutesAgo?: number;
};

const ALARM_SEEDS: AlarmSeed[] = [
  {
    id: "al-1",
    plantId: "p-baramgol",
    type: "grid_fault",
    message: "계통 이상(정전)",
    minutesAgo: 30,
    acknowledged: false,
  },
  {
    id: "al-2",
    plantId: "p-deulnyeok",
    inverter: 3,
    type: "comm_loss",
    message: "INV-03 통신 두절",
    minutesAgo: 65,
    acknowledged: false,
  },
  {
    id: "al-3",
    plantId: "p-haessal1",
    inverter: 4,
    type: "low_generation",
    message: "INV-04 발전 저하",
    minutesAgo: 50,
    acknowledged: false,
  },
  {
    id: "al-4",
    plantId: "p-solmaru",
    type: "comm_loss",
    message: "RTU 통신 두절",
    minutesAgo: 120,
    acknowledged: true,
  },
  {
    id: "al-5",
    plantId: "p-noeul",
    inverter: 2,
    type: "inverter_fault",
    message: "INV-02 인버터 고장",
    minutesAgo: 300,
    acknowledged: true,
    resolvedMinutesAgo: 240,
  },
  {
    id: "al-6",
    plantId: "p-gangbyeon",
    inverter: 1,
    type: "comm_loss",
    message: "INV-01 통신 두절",
    minutesAgo: 40,
    acknowledged: false,
  },
  {
    id: "al-7",
    plantId: "p-pureundeul",
    inverter: 2,
    type: "low_generation",
    message: "INV-02 발전 저하",
    minutesAgo: 200,
    acknowledged: true,
  },
];

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function buildAlarms(now: Date): Alarm[] {
  return ALARM_SEEDS.map((a) => ({
    id: a.id,
    plantId: a.plantId,
    plantName: PLANTS.find((p) => p.id === a.plantId)!.name,
    inverterName: a.inverter === undefined ? null : inverterName(a.inverter),
    type: a.type,
    level: ALARM_LEVEL_BY_TYPE[a.type],
    message: a.message,
    occurredAt: minutesAgo(now, a.minutesAgo).toISOString(),
    acknowledged: a.acknowledged,
    resolvedAt:
      a.resolvedMinutesAgo === undefined
        ? null
        : iso(minutesAgo(now, a.resolvedMinutesAgo)),
  }));
}

/* ---------- 날씨(가상). 실제로는 백엔드가 기상청 Open API로 받는다. ---------- */

const CONDITIONS = ["맑음", "맑음", "구름많음", "흐림", "맑음", "비"] as const;

function weatherOf(seed: PlantSeed, now: Date): Weather {
  const h = hashOf(seed.id);
  const condition = CONDITIONS[(h + now.getHours()) % CONDITIONS.length];
  const precipitationProbability =
    condition === "비"
      ? 70
      : condition === "흐림"
        ? 40
        : condition === "구름많음"
          ? 20
          : 10;
  const temperatureC =
    Math.round((2 + 8 * sunFactor(hourOf(now)) + (38 - seed.latitude)) * 10) /
    10;
  return { condition, temperatureC, precipitationProbability };
}

/* ---------- 발전소 실시간 현황 계산 (판정은 domain 규칙 사용) ---------- */

type PlantModel = {
  realtime: PlantRealtime;
  snapshot: PlantSnapshot;
};

const last = <T>(list: readonly T[]) => list[list.length - 1];

export function simulatePlant(
  seed: PlantSeed,
  alarms: readonly Alarm[],
  now: Date,
): PlantModel {
  const active = alarms.filter(
    (a) => a.plantId === seed.id && a.resolvedAt === null,
  );
  const sims = Array.from({ length: seed.inverterCount }, (_, i) =>
    simulateInverter(seed, i + 1, now),
  );

  const inverters: InverterRealtime[] = sims.map((sim) => {
    const comm = commStatus(
      sim.readings.map((r) => r.at),
      now,
    );
    const latest = last(sim.readings);
    const live = comm === "normal" && latest !== undefined;
    const types = active
      .filter((a) => a.inverterName === sim.name)
      .map((a) => a.type);
    const max = maxWithFirstTime(
      sim.readings.map((r) => ({ at: r.at, value: r.outputKw })),
    );
    const avg = (p: PhaseValues) => (p.r + p.s + p.t) / 3;
    return {
      id: sim.id,
      name: sim.name,
      status: inverterStatus(comm, types, live ? latest.dcCurrentA : 0),
      commStatus: comm,
      outputKw: live ? latest.outputKw : null,
      voltageV: live ? avg(latest.voltage) : null,
      currentA: live ? avg(latest.current) : null,
      temperatureC: live ? latest.temperatureC : null,
      todayMaxOutput: live ? { kw: max.value, at: iso(max.at) } : null,
      cumulativeEnergyKwh: live
        ? sim.baseCumulativeKwh +
          sim.readings.reduce((s, r) => s + r.intervalKwh, 0)
        : null,
      lastReceivedAt: iso(latest?.at ?? null),
    };
  });

  // 발전소 통신: 어느 인버터든 받은 주기통신 시각으로 판정
  const received = [
    ...new Set(sims.flatMap((s) => s.readings.map((r) => r.at.getTime()))),
  ].map((t) => new Date(t));
  const plantComm = commStatus(received, now);
  const liveLatest = sims
    .filter((_, i) => inverters[i].commStatus === "normal")
    .map((s) => last(s.readings))
    .filter((r): r is Reading => r !== undefined);

  const voltage = averageVoltage(liveLatest.map((r) => r.voltage));
  const dcCurrentA = liveLatest.reduce((s, r) => s + r.dcCurrentA, 0);
  const currentOutputKw = liveLatest.reduce((s, r) => s + r.outputKw, 0);

  // 구간 발전량은 구간이 시작한 시각의 시간대에 넣는다(10:00:12 수신 = 09:55~10:00 구간).
  const intervals = sims.flatMap((s) =>
    s.readings.map((r) => ({
      at: new Date(
        r.at.getTime() - RECEIVE_DELAY_SEC * 1000 - INTERVAL_MIN * 60_000,
      ),
      value: r.intervalKwh,
    })),
  );
  const todayEnergyKwh = sumCountedEnergy(intervals.map((i) => i.value));

  // 발전소 출력 추이: 같은 슬롯의 인버터 출력 합
  const bySlot = new Map<number, number>();
  for (const s of sims) {
    for (const r of s.readings)
      bySlot.set(
        r.at.getTime(),
        (bySlot.get(r.at.getTime()) ?? 0) + r.outputKw,
      );
  }
  const max = maxWithFirstTime(
    [...bySlot].map(([t, value]) => ({ at: new Date(t), value })),
  );
  const updatedAt = received.length
    ? new Date(Math.max(...received.map((d) => d.getTime())))
    : null;
  const old = plantComm === "abnormal";

  const realtime: PlantRealtime = {
    plant: {
      id: seed.id,
      name: seed.name,
      region: seed.region,
      capacityKw: seed.capacityKw,
      voltageType: seed.voltageType,
    },
    weather: weatherOf(seed, now),
    updatedAt: iso(updatedAt),
    grid: {
      status: old
        ? null
        : gridStatus(voltage > 0 ? voltage : null, seed.voltageType),
      voltageV: old ? null : voltage,
    },
    comm: { status: plantComm },
    operation: {
      status: operationStatus(plantComm, dcCurrentA),
      dcCurrentA: old ? null : dcCurrentA,
    },
    currentOutputKw,
    todayEnergyKwh,
    maxOutput: { kw: max.value, at: iso(max.at) },
    utilizationPercent: utilizationPercent(todayEnergyKwh, seed.capacityKw),
    generationHours: generationHours(todayEnergyKwh, seed.capacityKw),
    voltageV: old ? null : voltage,
    currentA: old ? null : totalCurrent(liveLatest.map((r) => r.current)),
    irradianceWm2: old
      ? null
      : 1000 * 0.85 * sunFactor(hourOf(now)) * wiggle(`${seed.id}irr`, now),
    hourlyEnergyKwh: hourlyEnergy(intervals),
    inverters,
  };

  const snapshot: PlantSnapshot = {
    id: seed.id,
    name: seed.name,
    region: seed.region,
    latitude: seed.latitude,
    longitude: seed.longitude,
    capacityKw: seed.capacityKw,
    commStatus: plantComm,
    currentOutputKw: old ? null : currentOutputKw,
    todayEnergyKwh: old ? null : todayEnergyKwh,
    activeAlarmLevels: active.map((a) => a.level),
  };

  return { realtime, snapshot };
}
