import type {
  Alarm,
  EquipmentDevice,
  EquipmentPoint,
  InverterControlStatus,
  InverterRealtime,
  OperationPoint,
  PlantControl,
  PlantPoints,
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
import {
  DEVICE_POINTS,
  type PointKey,
  type PointStatus,
} from "@/domain/equipment/points";
import { utilizationPercent } from "@/features/dashboard/rules";
import { controlEffects, reactiveAt, stoppedAt } from "./controlEffects";
import {
  INTERVAL_MIN,
  RECEIVE_DELAY_SEC,
  cumulativeEnergy,
  dayWeather,
  daySlots,
  hashOf,
  hourOf,
  irradianceAt,
  plantModel,
  sunFactor,
  type WeatherKind,
  wiggle,
} from "./sim";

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
  /** 설치일(YYYY-MM-DD). 이날부터 발전 기록이 있다. */
  installedOn: string;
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
    installedOn: "2022-04-15",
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
    installedOn: "2023-06-01",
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
    installedOn: "2021-09-10",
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
    installedOn: "2024-03-20",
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
    installedOn: "2020-05-01",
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
    installedOn: "2023-08-25",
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
    installedOn: "2025-07-01",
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
    installedOn: "2024-10-05",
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
    installedOn: "2022-11-11",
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
    installedOn: "2023-02-14",
    inverterConditions: [{ inverter: 2, kind: "derated", factor: 0.7 }],
  },
];

export const inverterName = (n: number) => `INV-${String(n).padStart(2, "0")}`;

/* ---------- 5분 계측값 ---------- */

/** DC 동작 전압(V). DC 전류는 출력 ÷ 이 전압으로 계산한다. */
const DC_NOMINAL_V = 650;

type Reading = {
  /** 수신 시각 */
  at: Date;
  outputKw: number;
  /** 직전 5분 구간 발전량 */
  intervalKwh: number;
  dcCurrentA: number;
  dcVoltageV: number;
  voltage: PhaseValues;
  current: PhaseValues;
  temperatureC: number;
};

type InverterSim = {
  id: string;
  name: string;
  /** 누적발전량. 계산하지 않았으면 null */
  cumulativeKwh: number | null;
  readings: Reading[];
};

/** 오늘 0시부터 조회 시각까지 인버터별 5분 계측값 */
function simulateInverters(
  seed: PlantSeed,
  now: Date,
  withCumulative: boolean,
): InverterSim[] {
  const model = plantModel(seed);
  const nowMs = now.getTime();
  const nominalV = seed.voltageType === "line" ? 380 : 220;
  const phases = seed.voltageType === "line" ? Math.sqrt(3) : 3;
  // 설치 이후 전체를 더하므로 필요할 때만 계산한다(대시보드는 쓰지 않음).
  const cumulative = withCumulative
    ? cumulativeEnergy(model, nowMs, nowMs)
    : null;
  const sims: InverterSim[] = model.inverters.map((inv, i) => ({
    id: inv.id,
    name: inverterName(inv.n),
    cumulativeKwh: cumulative?.[i] ?? null,
    readings: [],
  }));

  for (const slot of daySlots(model, now, nowMs, nowMs)) {
    const slotTime = new Date(slot.slotMs);
    slot.outputs.forEach((outputKw, i) => {
      if (outputKw === null) return;
      const { id } = sims[i];
      const derate = model.inverters[i].derate;
      const v = slot.outage
        ? 0.4
        : nominalV * wiggle(`${id}v`, slotTime, 0.006);
      const acPerPhase =
        outputKw > 0 ? (outputKw * 1000) / (phases * v * 0.99) : 0;
      sims[i].readings.push({
        at: new Date(slot.atMs),
        outputKw,
        intervalKwh: (outputKw * INTERVAL_MIN) / 60,
        dcCurrentA: outputKw > 0 ? (outputKw * 1000) / DC_NOMINAL_V : 0,
        // 발전 중에는 MPPT 전압 부근, 발전이 없으면 0
        dcVoltageV:
          outputKw > 0 ? DC_NOMINAL_V * wiggle(`${id}dc`, slotTime, 0.02) : 0,
        voltage: { r: v, s: v * 1.003, t: v * 0.997 },
        current: { r: acPerPhase, s: acPerPhase * 1.01, t: acPerPhase * 0.99 },
        temperatureC:
          4 +
          28 * slot.sun * derate +
          (hashOf(id) % 30) / 10 +
          0.6 * wiggle(`${id}t`, slotTime, 1),
      });
    });
  }
  return sims;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/* ---------- 날씨(가상). 실제로는 백엔드가 기상청 Open API로 받는다. ---------- */

const PRECIPITATION: Record<WeatherKind, number> = {
  맑음: 10,
  구름많음: 20,
  흐림: 40,
  비: 70,
};

function weatherOf(seed: PlantSeed, now: Date): Weather {
  const condition = dayWeather(plantModel(seed), now);
  const temperatureC =
    Math.round((2 + 8 * sunFactor(hourOf(now)) + (38 - seed.latitude)) * 10) /
    10;
  return {
    condition,
    temperatureC,
    precipitationProbability: PRECIPITATION[condition],
  };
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
  { withCumulative = true }: { withCumulative?: boolean } = {},
): PlantModel {
  const active = alarms.filter(
    (a) => a.plantId === seed.id && a.resolvedAt === null,
  );
  const sims = simulateInverters(seed, now, withCumulative);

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
      cumulativeEnergyKwh: live ? sim.cumulativeKwh : null,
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
    irradianceWm2: old ? null : irradianceAt(plantModel(seed), now),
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

/* ---------- 발전소 제어 (CTL-003 ~ 007) ---------- */

const TREND_MS = 60 * 60_000;

/**
 * 제어 화면 데이터: 인버터별 유효·무효전력, 역률, 최근 1시간 추이.
 * 처리 중인 요청(pending)은 db가 채운다.
 */
export function plantControl(
  seed: PlantSeed,
  alarms: readonly Alarm[],
  now: Date,
): PlantControl {
  const { realtime } = simulatePlant(seed, alarms, now, {
    withCumulative: false,
  });
  const sims = simulateInverters(seed, now, false);
  const effects = controlEffects();
  const model = plantModel(seed);
  const inverters: InverterControlStatus[] = realtime.inverters.map(
    (inv, i) => {
      const live = inv.commStatus === "normal" && inv.outputKw !== null;
      const own = effects.get(inv.id);
      const slotMs = (r: Reading) => r.at.getTime() - RECEIVE_DELAY_SEC * 1000;
      // 최근 1시간: 마지막 수신부터 60분 전까지(5분 13점)
      const latestMs = sims[i].readings.at(-1)?.at.getTime() ?? 0;
      const trend: OperationPoint[] = live
        ? sims[i].readings
            .filter((r) => r.at.getTime() >= latestMs - TREND_MS)
            .map((r) => {
              const q = reactiveAt(own, slotMs(r), r.outputKw);
              return {
                at: r.at.toISOString(),
                activeKw: r.outputKw,
                reactiveKvar: q.kvar,
                powerFactor: q.powerFactor,
              };
            })
        : [];
      const latest = sims[i].readings.at(-1);
      const q =
        live && latest ? reactiveAt(own, slotMs(latest), inv.outputKw!) : null;
      return {
        id: inv.id,
        name: inv.name,
        commStatus: inv.commStatus,
        ratedKw: model.inverters[i].capacityKw,
        activeKw: live ? inv.outputKw : null,
        reactiveKvar: q ? q.kvar : null,
        powerFactor: q ? q.powerFactor : null,
        lastReceivedAt: inv.lastReceivedAt,
        dcCurrentA: live && latest ? latest.dcCurrentA : null,
        stopped: stoppedAt(own, now.getTime()),
        pending: null,
        pendingScan: null,
        trend,
      };
    },
  );
  return {
    plant: realtime.plant,
    weather: realtime.weather,
    updatedAt: realtime.updatedAt,
    irradianceWm2: realtime.irradianceWm2,
    inverters,
  };
}

/**
 * 설비 포인트 (PNT-001): 인버터 포인트 11개와 일사량계.
 * 값은 실시간 모니터링·제어 화면과 같은 시뮬레이션의 마지막 계측값이다.
 */
export function plantPoints(
  seed: PlantSeed,
  alarms: readonly Alarm[],
  now: Date,
): Omit<PlantPoints, "points"> & { points: EquipmentPoint[] } {
  const control = plantControl(seed, alarms, now);
  const sims = simulateInverters(seed, now, false);
  const points: EquipmentPoint[] = [];
  const push = (
    device: EquipmentDevice,
    status: PointStatus,
    receivedAt: string | null,
    values: Partial<Record<PointKey, number | null>>,
  ) => {
    for (const def of DEVICE_POINTS[device.kind]) {
      points.push({
        deviceId: device.id,
        deviceName: device.name,
        key: def.key,
        name: def.name,
        unit: def.unit,
        value: status === "old" ? null : (values[def.key] ?? null),
        receivedAt,
        status,
      });
    }
  };
  const devices: EquipmentDevice[] = control.inverters.map((inv) => ({
    id: inv.id,
    name: inv.name,
    kind: "inverter",
  }));
  control.inverters.forEach((inv, i) => {
    const r = sims[i].readings.at(-1);
    const status: PointStatus =
      inv.commStatus === "normal" && r ? "normal" : "old";
    push(devices[i], status, inv.lastReceivedAt, {
      active_power: inv.activeKw,
      reactive_power: inv.reactiveKvar,
      voltage_r: r?.voltage.r,
      voltage_s: r?.voltage.s,
      voltage_t: r?.voltage.t,
      current_r: r?.current.r,
      current_s: r?.current.s,
      current_t: r?.current.t,
      temperature: r?.temperatureC,
      dc_voltage: r?.dcVoltageV,
      dc_current: r?.dcCurrentA,
    });
  });
  const meter: EquipmentDevice = {
    id: `${seed.id}-irr`,
    name: "일사량계",
    kind: "irradiance_meter",
  };
  devices.push(meter);
  push(
    meter,
    control.irradianceWm2 === null ? "old" : "normal",
    control.updatedAt,
    {
      irradiance: control.irradianceWm2,
    },
  );
  return {
    plant: { id: seed.id, name: seed.name },
    updatedAt: control.updatedAt,
    devices,
    points,
  };
}
