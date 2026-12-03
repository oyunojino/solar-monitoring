import type { Alarm, AlarmType, PlantSnapshot } from "@/api/types";
import { ALARM_LEVEL_BY_TYPE } from "@/features/alarm/rules";

/** 가상 발전소. 이름, 위치, 용량 모두 지어낸 값이다. */
export type PlantSeed = {
  id: string;
  businessId: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  capacityKw: number;
  /** 정격 대비 평균 발전 성능(일사·손실 반영) */
  performance: number;
  /** 이상 상황 흉내 */
  condition?:
    | { kind: "outage"; sinceMinutesAgo: number }
    | { kind: "derated"; factor: number }
    | { kind: "comm_lost" };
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
    performance: 0.46,
    condition: { kind: "derated", factor: 0.9 },
  },
  {
    id: "p-haessal2",
    businessId: "biz-gaon",
    name: "햇살2발전소",
    region: "전북 김제시",
    latitude: 35.8,
    longitude: 126.88,
    capacityKw: 499.5,
    performance: 0.45,
  },
  {
    id: "p-deulnyeok",
    businessId: "biz-gaon",
    name: "들녘발전소",
    region: "충남 서산시",
    latitude: 36.78,
    longitude: 126.45,
    capacityKw: 1250,
    performance: 0.44,
    condition: { kind: "derated", factor: 0.8 },
  },
  {
    id: "p-baramgol",
    businessId: "biz-gaon",
    name: "바람골발전소",
    region: "경북 의성군",
    latitude: 36.35,
    longitude: 128.7,
    capacityKw: 750,
    performance: 0.45,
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
    performance: 0.47,
  },
  {
    id: "p-solmaru",
    businessId: "biz-gaon",
    name: "솔마루발전소",
    region: "강원 삼척시",
    latitude: 37.45,
    longitude: 129.17,
    capacityKw: 299,
    performance: 0.43,
    condition: { kind: "comm_lost" },
  },
  {
    id: "p-saebyeok",
    businessId: "biz-gaon",
    name: "새벽발전소",
    region: "경기 이천시",
    latitude: 37.27,
    longitude: 127.44,
    capacityKw: 499,
    performance: 0.44,
  },
  {
    id: "p-narae1",
    businessId: "biz-narae",
    name: "나래1발전소",
    region: "전남 영암군",
    latitude: 34.8,
    longitude: 126.7,
    capacityKw: 650,
    performance: 0.46,
  },
  {
    id: "p-gangbyeon",
    businessId: "biz-narae",
    name: "강변발전소",
    region: "충북 충주시",
    latitude: 36.99,
    longitude: 127.93,
    capacityKw: 420,
    performance: 0.43,
    condition: { kind: "derated", factor: 0.85 },
  },
  {
    id: "p-pureundeul",
    businessId: "biz-narae",
    name: "푸른들발전소",
    region: "경북 상주시",
    latitude: 36.41,
    longitude: 128.16,
    capacityKw: 880,
    performance: 0.45,
  },
];

/* ---------- 일사 곡선(가상): 06시~19시 사인 곡선 ---------- */
const SUNRISE_H = 6;
const DAYLIGHT_H = 13;

const hourOfDay = (d: Date) =>
  d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;

/** 정격 1kW당 순간 출력 비율 */
function sunFactor(hour: number): number {
  if (hour <= SUNRISE_H || hour >= SUNRISE_H + DAYLIGHT_H) return 0;
  return Math.sin((Math.PI * (hour - SUNRISE_H)) / DAYLIGHT_H);
}

/** 정격 1kW당 00:00부터 hour까지 발전량(kWh) = sunFactor의 적분 */
function energyUntil(hour: number): number {
  const h = Math.min(Math.max(hour, SUNRISE_H), SUNRISE_H + DAYLIGHT_H);
  return (
    (DAYLIGHT_H / Math.PI) *
    (1 - Math.cos((Math.PI * (h - SUNRISE_H)) / DAYLIGHT_H))
  );
}

/** 분 단위로 조금씩 흔들리는 값(구름 흉내). 같은 시각·발전소면 같은 값이다. */
function wiggle(seed: string, d: Date): number {
  const s = [...seed].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const minute = d.getHours() * 60 + d.getMinutes();
  return 1 + 0.04 * Math.sin(minute * 0.7 + s);
}

export function plantSnapshot(
  seed: PlantSeed,
  activeAlarmLevels: PlantSnapshot["activeAlarmLevels"],
  now: Date,
): PlantSnapshot {
  const base = {
    id: seed.id,
    name: seed.name,
    region: seed.region,
    latitude: seed.latitude,
    longitude: seed.longitude,
    capacityKw: seed.capacityKw,
    activeAlarmLevels,
  };
  if (seed.condition?.kind === "comm_lost") {
    return {
      ...base,
      commStatus: "abnormal",
      currentOutputKw: null,
      todayEnergyKwh: null,
    };
  }

  const peak = seed.capacityKw * seed.performance;
  const hour = hourOfDay(now);
  let output = peak * sunFactor(hour) * wiggle(seed.id, now);
  let energy = peak * energyUntil(hour);

  if (seed.condition?.kind === "outage") {
    const since = new Date(
      now.getTime() - seed.condition.sinceMinutesAgo * 60_000,
    );
    output = 0;
    energy =
      peak *
      energyUntil(since.getDate() === now.getDate() ? hourOfDay(since) : 0);
  } else if (seed.condition?.kind === "derated") {
    output *= seed.condition.factor;
    energy *= (1 + seed.condition.factor) / 2;
  }
  return {
    ...base,
    commStatus: "normal",
    currentOutputKw: output,
    todayEnergyKwh: energy,
  };
}

/* ---------- 가상 알람: 조회 시각 기준 상대 시간 ---------- */

type AlarmSeed = {
  id: string;
  plantId: string;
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
    type: "comm_loss",
    message: "INV-03 통신 두절",
    minutesAgo: 65,
    acknowledged: false,
  },
  {
    id: "al-3",
    plantId: "p-haessal1",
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
    type: "inverter_fault",
    message: "INV-02 인버터 고장",
    minutesAgo: 300,
    acknowledged: true,
    resolvedMinutesAgo: 240,
  },
  {
    id: "al-6",
    plantId: "p-gangbyeon",
    type: "comm_loss",
    message: "INV-01 통신 두절",
    minutesAgo: 40,
    acknowledged: false,
  },
  {
    id: "al-7",
    plantId: "p-pureundeul",
    type: "low_generation",
    message: "INV-02 발전 저하",
    minutesAgo: 200,
    acknowledged: true,
  },
];

const ago = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000).toISOString();

export function buildAlarms(now: Date): Alarm[] {
  return ALARM_SEEDS.map((a) => ({
    id: a.id,
    plantId: a.plantId,
    plantName: PLANTS.find((p) => p.id === a.plantId)!.name,
    type: a.type,
    level: ALARM_LEVEL_BY_TYPE[a.type],
    message: a.message,
    occurredAt: ago(now, a.minutesAgo),
    acknowledged: a.acknowledged,
    resolvedAt:
      a.resolvedMinutesAgo === undefined
        ? null
        : ago(now, a.resolvedMinutesAgo),
  }));
}
