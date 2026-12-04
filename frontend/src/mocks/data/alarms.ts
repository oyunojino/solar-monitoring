/**
 * 가상 알람. 실제로는 수집 서비스가 수신 데이터로 판정해 만든다(ALM-001).
 * - 현재 알람: 실시간·대시보드 화면의 이상 상황과 맞춘 고정 알람(조회 시각 기준 상대 시간)
 * - 지난 알람: 발전소별 이상 구간을 날짜마다 만들고 발생·해제 규칙(trackAlarms)으로 알람을 만든다.
 * - 데모 알람: 실시간 알람 스트림을 처음 연 뒤부터 일정 간격으로 하나씩 생긴다(ALM-004 시연).
 * 확인 기록(ALM-002)은 localStorage에 남긴다.
 */
import type { Alarm, AlarmAck, AlarmType } from "@/api/types";
import { trackAlarms } from "@/domain/monitoring/alarm";
import { ALARM_LEVEL_BY_TYPE, ALARM_TYPE_LABEL } from "@/features/alarm/rules";
import { inverterName, PLANTS, type PlantSeed } from "./plants";
import { dayIndex, mix, plantModel, startOfDay } from "./sim";
import { readJson, readStore, writeStore } from "./storage";
import { commLossWindow, faultWindow } from "@/domain/simulator/rules";
import { allInjections, simStops } from "./simState";

const MINUTE = 60_000;
const DAY = 86_400_000;
const minutesAgo = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * MINUTE);

type Draft = Omit<Alarm, "plantName" | "level" | "acknowledged" | "ack"> & {
  ack: AlarmAck | null;
};

function messageOf(
  type: AlarmType,
  inverter: string | null,
  detail: string | null,
): string {
  if (type === "grid_fault") return `계통 이상(${detail ?? "정전 감지"})`;
  if (inverter) return `${inverter} ${ALARM_TYPE_LABEL[type]}`;
  return type === "comm_loss" ? "RTU 통신 두절" : ALARM_TYPE_LABEL[type];
}

/* ---------- 현재 알람(고정) ---------- */

type Seed = {
  id: string;
  plantId: string;
  inverter?: number;
  type: AlarmType;
  detail?: string;
  minutesAgo: number;
  resolvedMinutesAgo?: number;
  /** 미리 확인된 알람의 확인 기록 */
  ack?: { by: string; afterMinutes: number; memo: string };
};

const SEEDS: Seed[] = [
  {
    id: "al-1",
    plantId: "p-baramgol",
    type: "grid_fault",
    detail: "정전 감지",
    minutesAgo: 30,
  },
  {
    id: "al-2",
    plantId: "p-deulnyeok",
    inverter: 3,
    type: "comm_loss",
    minutesAgo: 65,
  },
  {
    id: "al-3",
    plantId: "p-haessal1",
    inverter: 4,
    type: "low_generation",
    minutesAgo: 50,
  },
  {
    id: "al-4",
    plantId: "p-solmaru",
    type: "comm_loss",
    minutesAgo: 120,
    ack: { by: "이운영", afterMinutes: 15, memo: "현장 RTU 전원 점검 요청" },
  },
  {
    id: "al-5",
    plantId: "p-noeul",
    inverter: 2,
    type: "inverter_fault",
    minutesAgo: 300,
    resolvedMinutesAgo: 240,
    ack: {
      by: "김관리",
      afterMinutes: 20,
      memo: "인버터 재기동 후 정상 운전 확인",
    },
  },
  {
    id: "al-6",
    plantId: "p-gangbyeon",
    inverter: 1,
    type: "comm_loss",
    minutesAgo: 40,
  },
  {
    id: "al-7",
    plantId: "p-pureundeul",
    inverter: 2,
    type: "low_generation",
    minutesAgo: 200,
    ack: {
      by: "이운영",
      afterMinutes: 30,
      memo: "모듈 오염 여부 현장 점검 예정",
    },
  },
];

function seedAlarms(now: Date): Draft[] {
  return SEEDS.map((a) => {
    const occurredAt = minutesAgo(now, a.minutesAgo);
    const inverter = a.inverter === undefined ? null : inverterName(a.inverter);
    const detail = a.detail ?? null;
    return {
      id: a.id,
      plantId: a.plantId,
      inverterName: inverter,
      type: a.type,
      message: messageOf(a.type, inverter, detail),
      detail,
      occurredAt: occurredAt.toISOString(),
      resolvedAt:
        a.resolvedMinutesAgo === undefined
          ? null
          : minutesAgo(now, a.resolvedMinutesAgo).toISOString(),
      ack: a.ack
        ? {
            by: a.ack.by,
            at: new Date(
              occurredAt.getTime() + a.ack.afterMinutes * MINUTE,
            ).toISOString(),
            memo: a.ack.memo,
          }
        : null,
    };
  });
}

/* ---------- 지난 알람(생성) ---------- */

/** 지난 알람을 만드는 기간 */
const HISTORY_DAYS = 400;
/** 지난 알람은 모두 이미 확인한 것으로 둔다. 확인한 사람(가상) */
const STAFF = ["김관리", "이운영", "최운영"];
const MEMOS: Record<AlarmType, string[]> = {
  comm_loss: [
    "통신 모뎀 재부팅 후 복구 확인",
    "통신사 회선 장애, 복구 확인",
    "RTU 전원 재투입",
  ],
  low_generation: [
    "모듈 세척 일정 등록",
    "구름 영향, 이상 없음",
    "스트링 점검 후 정상",
  ],
  inverter_fault: [
    "인버터 리셋 후 정상 운전",
    "제조사 A/S 접수, 부품 교체 완료",
  ],
  grid_fault: [
    "한전 계통 정전, 복전 후 정상",
    "계통 전압 변동, 한전 확인 요청",
  ],
};
const SLOT = 5 * MINUTE;

/** 하루 하나 이하의 이상 구간. 없으면 null */
function episodeOf(seed: PlantSeed, day: Date) {
  const { hash } = plantModel(seed);
  const idx = dayIndex(day);
  const r = mix(hash, idx, 301);
  const type: AlarmType | null =
    r < 0.06
      ? "comm_loss"
      : r < 0.095
        ? "low_generation"
        : r < 0.11
          ? "inverter_fault"
          : r < 0.12
            ? "grid_fault"
            : null;
  if (!type) return null;
  const plantLevel =
    type === "grid_fault" ||
    (type === "comm_loss" && mix(hash, idx, 303) < 0.2);
  const inverter = plantLevel
    ? null
    : inverterName(1 + Math.floor(mix(hash, idx, 302) * seed.inverterCount));
  const startMinute =
    type === "comm_loss"
      ? Math.floor(mix(hash, idx, 304) * 288) * 5
      : 480 + Math.floor(mix(hash, idx, 304) * 96) * 5;
  const slots = 3 + Math.floor(mix(hash, idx, 305) * 34);
  const flicker = mix(hash, idx, 306) < 0.3;
  const detail =
    type === "grid_fault"
      ? mix(hash, idx, 307) < 0.6
        ? "정전 감지"
        : "전압 이상"
      : null;
  return {
    type,
    inverter,
    detail,
    start: startOfDay(day).getTime() + startMinute * MINUTE,
    slots,
    flicker,
    pick: mix(hash, idx, 308),
  };
}

function historyAlarms(now: Date): Draft[] {
  const drafts: Draft[] = [];
  const today = startOfDay(now);
  // 지금 이상 상황(현재 알람)과 겹치지 않게 하루 전까지 끝난 구간만 쓴다.
  const cutoff = now.getTime() - DAY;
  for (const seed of PLANTS) {
    const { installedOn } = plantModel(seed);
    const first = new Date(
      Math.max(installedOn.getTime(), today.getTime() - HISTORY_DAYS * DAY),
    );
    for (
      let d = startOfDay(first);
      d < today;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
    ) {
      const ep = episodeOf(seed, d);
      if (!ep) continue;
      // 5분 관찰: 이상 구간(중간에 짧게 정상인 슬롯이 끼면 중복 생성하지 않는다) 뒤 정상 15분
      const observations = Array.from({ length: ep.slots + 3 }, (_, i) => ({
        at: new Date(ep.start + i * SLOT),
        abnormal:
          i < ep.slots && !(ep.flicker && i === Math.floor(ep.slots / 2)),
      }));
      for (const alarm of trackAlarms(observations)) {
        if (!alarm.resolvedAt || alarm.resolvedAt.getTime() > cutoff) continue;
        const ackAt = new Date(
          alarm.occurredAt.getTime() +
            (10 + Math.floor(ep.pick * 120)) * MINUTE,
        );
        const memos = MEMOS[ep.type];
        drafts.push({
          id: `h-${seed.id}-${alarm.occurredAt.getTime()}`,
          plantId: seed.id,
          inverterName: ep.inverter,
          type: ep.type,
          message: messageOf(ep.type, ep.inverter, ep.detail),
          detail: ep.detail,
          occurredAt: alarm.occurredAt.toISOString(),
          resolvedAt: alarm.resolvedAt.toISOString(),
          ack: {
            by: STAFF[Math.floor(ep.pick * STAFF.length)],
            at: ackAt.toISOString(),
            memo: memos[Math.floor(ep.pick * 997) % memos.length],
          },
        });
      }
    }
  }
  return drafts;
}

// 지난 알람은 날짜가 바뀔 때만 다시 만든다.
let historyCache: { key: number; drafts: Draft[] } | null = null;
/** 발전소가 등록·수정되면 지난 알람을 다시 만든다. */
export const forgetAlarmHistory = () => {
  historyCache = null;
};
function cachedHistory(now: Date): Draft[] {
  const key = dayIndex(now);
  if (historyCache?.key !== key)
    historyCache = { key, drafts: historyAlarms(now) };
  return historyCache.drafts;
}

/* ---------- 데모 알람(실시간 알람 시연) ---------- */

const DEMO_START_KEY = "mock:demo-alarm-start";
const DEMO_TYPES: AlarmType[] = [
  "grid_fault",
  "comm_loss",
  "low_generation",
  "inverter_fault",
];
/** 데모 알람은 발생 15분 뒤 해제된다(이상 5분 + 정상 10분 유지). */
const DEMO_RESOLVE_MINUTES = 15;

/** 데모 알람 간격. 0이면 만들지 않는다. 개발 모드는 .env.development에서 정한다. */
export const demoAlarmSettings = {
  intervalMs:
    Number(process.env.NEXT_PUBLIC_DEMO_ALARM_INTERVAL_SEC ?? 0) * 1000,
};

const demoSlot = (ms: number) => Math.floor(ms / demoAlarmSettings.intervalMs);

/** 스트림을 처음 열면 다음 간격부터 데모 알람을 만든다. 탭이 여러 개여도 같은 알람이다. */
export function startDemoAlarms(now: Date) {
  if (demoAlarmSettings.intervalMs <= 0 || readStore(DEMO_START_KEY)) return;
  writeStore(DEMO_START_KEY, String(demoSlot(now.getTime()) + 1));
}

function demoAlarms(now: Date): Draft[] {
  const start = Number(readStore(DEMO_START_KEY));
  if (demoAlarmSettings.intervalMs <= 0 || !start) return [];
  const drafts: Draft[] = [];
  for (
    let s = Math.max(start, demoSlot(now.getTime()) - 200);
    s <= demoSlot(now.getTime());
    s++
  ) {
    const seed = PLANTS[(s * 3) % PLANTS.length];
    const type = DEMO_TYPES[s % DEMO_TYPES.length];
    const inverter =
      type === "grid_fault" ? null : inverterName(1 + (s % seed.inverterCount));
    const detail = type === "grid_fault" ? "정전 감지" : null;
    const occurredAt = s * demoAlarmSettings.intervalMs;
    const resolvedAt = occurredAt + DEMO_RESOLVE_MINUTES * MINUTE;
    drafts.push({
      id: `demo-${s}`,
      plantId: seed.id,
      inverterName: inverter,
      type,
      message: messageOf(type, inverter, detail),
      detail,
      occurredAt: new Date(occurredAt).toISOString(),
      resolvedAt:
        resolvedAt <= now.getTime() ? new Date(resolvedAt).toISOString() : null,
      ack: null,
    });
  }
  return drafts;
}

/** 스트림 이벤트 ID(데모 알람 ID)의 순번 */
export const demoSequence = (id: string | null) => {
  const m = /^demo-(\d+)$/.exec(id ?? "");
  return m ? Number(m[1]) : null;
};

/* ---------- 시뮬레이터 알람 (SIM-002, 003) ---------- */

const iso = (ms: number | null) =>
  ms === null ? null : new Date(ms).toISOString();

/**
 * 시뮬레이터 정지·이상 상황 주입으로 생긴 알람.
 * 정지·지연: 수신이 멈추고 10분 뒤 통신 두절. 장애: 시작에 인버터 고장. 해제는 정상 후 10분.
 */
export function simAlarms(now: Date): Draft[] {
  const nowMs = now.getTime();
  const drafts: Draft[] = [];
  const add = (
    id: string,
    plantId: string,
    inverter: string | null,
    type: AlarmType,
    w: { occurredMs: number; resolvedMs: number | null } | null,
  ) => {
    if (!w || w.occurredMs > nowMs) return;
    drafts.push({
      id,
      plantId,
      inverterName: inverter,
      type,
      message: messageOf(type, inverter, null),
      detail: null,
      occurredAt: iso(w.occurredMs)!,
      resolvedAt:
        w.resolvedMs !== null && w.resolvedMs <= nowMs
          ? iso(w.resolvedMs)
          : null,
      ack: null,
    });
  };
  for (const seed of PLANTS) {
    for (const stop of simStops(seed.id))
      add(
        `sim-stop-${seed.id}-${stop.fromMs}`,
        seed.id,
        null,
        "comm_loss",
        commLossWindow(stop.fromMs, stop.toMs),
      );
  }
  for (const j of allInjections()) {
    if (!PLANTS.some((p) => p.id === j.plantId)) continue;
    const inverter =
      j.target.kind === "inverter" ? inverterName(j.target.inverter) : null;
    if (j.type === "fault")
      add(
        `sim-${j.id}`,
        j.plantId,
        inverter,
        "inverter_fault",
        faultWindow(j.startMs, j.endMs),
      );
    if (j.type === "delay")
      add(
        `sim-${j.id}`,
        j.plantId,
        inverter,
        "comm_loss",
        commLossWindow(j.startMs, j.endMs),
      );
  }
  return drafts;
}

/* ---------- 확인 기록 ---------- */

const ACK_KEY = "mock:alarm-acks";

const savedAcks = () => readJson<Record<string, AlarmAck>>(ACK_KEY, {});

export function saveAck(id: string, ack: AlarmAck) {
  writeStore(ACK_KEY, JSON.stringify({ ...savedAcks(), [id]: ack }));
}

/* ---------- 전체 ---------- */

/** 모든 알람, 발생 시각 최신순 */
export function buildAlarms(now: Date): Alarm[] {
  const acks = savedAcks();
  return [
    ...seedAlarms(now),
    ...cachedHistory(now),
    ...demoAlarms(now),
    ...simAlarms(now),
  ]
    .filter((a) => new Date(a.occurredAt) <= now)
    .map((a) => {
      const ack = a.ack ?? acks[a.id] ?? null;
      return {
        ...a,
        plantName: PLANTS.find((p) => p.id === a.plantId)!.name,
        level: ALARM_LEVEL_BY_TYPE[a.type],
        acknowledged: ack !== null,
        ack,
      };
    })
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}
