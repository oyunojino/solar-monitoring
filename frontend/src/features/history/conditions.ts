import type { AlarmLevel, AlarmType, ControlResult } from "@/api/types";
import {
  HISTORY_MAX_DAYS,
  parseDateRange,
  parsePeriod,
  periodKey,
} from "@/domain/monitoring/period";

export type HistoryTab = "alarm" | "control";

/** 알람/제어 이력 조회 조건 (HIS-001). 주소(?tab=&from=&to=...)에 둔다. */
export type HistoryParams = {
  tab: HistoryTab;
  /** YYYY-MM-DD, 포함 */
  from: string;
  /** YYYY-MM-DD, 포함 */
  to: string;
  /** 빈 문자열이면 전체 발전소 */
  plantId: string;
  type: AlarmType | "";
  level: AlarmLevel | "";
  ack: "acked" | "unacked" | "";
  requesterId: string;
  result: ControlResult | "";
  /** 제어 이력의 인버터 조건(제어·IV 스캔 화면에서 들어온 경우) */
  inverterId: string;
  page: number;
  /** 확인·조치 패널에서 고른 알람(알람 이력만) */
  alarmId: string;
};

/** 기본 조회 기간: 최근 30일(오늘 포함) */
export const DEFAULT_DAYS = 30;

const ALARM_TYPES: AlarmType[] = [
  "comm_loss",
  "grid_fault",
  "inverter_fault",
  "low_generation",
];
const LEVELS: AlarmLevel[] = ["critical", "warning", "info"];
const RESULTS: ControlResult[] = ["success", "completed", "failure", "timeout"];

const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

export function defaultRange(now: Date): { from: string; to: string } {
  return {
    from: periodKey("day", addDays(now, -(DEFAULT_DAYS - 1))),
    to: periodKey("day", now),
  };
}

const oneOf = <T extends string>(
  list: readonly T[],
  v: string | null,
): T | "" => (list.includes(v as T) ? (v as T) : "");

/**
 * 조회 기간을 맞춘다. 형식이 틀리거나 시작이 끝보다 늦으면 기본 기간,
 * 끝이 오늘보다 뒤면 오늘, 1년을 넘으면 끝에서 1년 전까지.
 */
export function clampRange(
  from: string | null,
  to: string | null,
  now: Date,
): { from: string; to: string } {
  const today = periodKey("day", now);
  const end = to && parsePeriod("day", to) ? (to > today ? today : to) : null;
  if (!from || !end || typeof parseDateRange(from, end) === "string") {
    if (from && end && parseDateRange(from, end) === "too_long") {
      return {
        from: periodKey(
          "day",
          addDays(parsePeriod("day", end)!.start, -(HISTORY_MAX_DAYS - 1)),
        ),
        to: end,
      };
    }
    return defaultRange(now);
  }
  return { from, to: end };
}

/**
 * 주소 값을 조회 조건으로. 볼 수 없는 발전소는 전체, 고객은 제어 이력 탭을 쓸 수 없다.
 */
export function parseHistoryParams(
  search: URLSearchParams,
  options: {
    now: Date;
    plantIds: ReadonlySet<string>;
    canSeeControls: boolean;
  },
): HistoryParams {
  const tab: HistoryTab =
    search.get("tab") === "control" && options.canSeeControls
      ? "control"
      : "alarm";
  const plant = search.get("plant") ?? "";
  const page = Math.floor(Number(search.get("page")));
  const alarm = tab === "alarm";
  return {
    tab,
    ...clampRange(search.get("from"), search.get("to"), options.now),
    plantId: options.plantIds.has(plant) ? plant : "",
    type: alarm ? oneOf(ALARM_TYPES, search.get("type")) : "",
    level: alarm ? oneOf(LEVELS, search.get("level")) : "",
    ack: alarm ? oneOf(["acked", "unacked"] as const, search.get("ack")) : "",
    requesterId: alarm ? "" : (search.get("requester") ?? ""),
    result: alarm ? "" : oneOf(RESULTS, search.get("result")),
    inverterId: alarm
      ? ""
      : inverterOf(search.get("inverter"), plant, options.plantIds),
    page: page > 1 ? page : 1,
    alarmId: alarm ? (search.get("alarm") ?? "") : "",
  };
}

/** 가짜 API 인버터 id("p-haessal1-inv3")의 발전소 부분과 순번 */
const MOCK_INVERTER = /^(.+)-inv(\d+)$/;
/** 서버 인버터 id("INV-003") 등 주소에 넣을 수 있는 글자 */
const INVERTER_ID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * 인버터 id는 주소의 발전소가 있을 때만 쓴다. 가짜 API 형식("p-haessal1-inv3")은 그 발전소에 속해야 하고,
 * 서버 형식("INV-003")은 서버가 발전소와 함께 거른다.
 */
function inverterOf(
  id: string | null,
  plant: string,
  plantIds: ReadonlySet<string>,
): string {
  if (!id || !plantIds.has(plant) || !INVERTER_ID.test(id)) return "";
  const mock = id.match(MOCK_INVERTER);
  return !mock || mock[1] === plant ? id : "";
}

/** 조건 표시 이름: 조회된 이력의 인버터 이름, 없으면 가짜 API id의 순번("INV-03"), 그것도 아니면 id */
export const inverterLabel = (id: string, name?: string) => {
  if (name) return name;
  const n = Number(id.match(MOCK_INVERTER)?.[2]);
  return Number.isFinite(n) && n > 0 ? `INV-${String(n).padStart(2, "0")}` : id;
};

/** 조회 조건을 주소 쿼리로. 빈 조건과 1페이지는 뺀다. */
export function toHistorySearch(p: HistoryParams): string {
  const s = new URLSearchParams({ tab: p.tab, from: p.from, to: p.to });
  const optional: [string, string | number][] = [
    ["plant", p.plantId],
    ["type", p.type],
    ["level", p.level],
    ["ack", p.ack],
    ["requester", p.requesterId],
    ["result", p.result],
    ["inverter", p.inverterId],
  ];
  for (const [key, value] of optional) if (value) s.set(key, String(value));
  if (p.page > 1) s.set("page", String(p.page));
  if (p.alarmId) s.set("alarm", p.alarmId);
  return s.toString();
}

/** 탭을 바꾸면 기간과 발전소는 두고 나머지 조건과 페이지는 지운다. */
export const switchTab = (
  p: HistoryParams,
  tab: HistoryTab,
): HistoryParams => ({
  ...p,
  tab,
  type: "",
  level: "",
  ack: "",
  requesterId: "",
  result: "",
  inverterId: "",
  page: 1,
  alarmId: "",
});
