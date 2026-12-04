/**
 * RTU 통신 이력 (RTU-001, RTU-002).
 * 통신상태는 MON-007과 같은 규칙(15분 안 주기통신 2회 이상 정상 수신)으로 정상 / OLD만 쓴다.
 */
import { formatNumber, OLD_TEXT } from "@/lib/format";
import { parsePeriod, periodKey } from "@/domain/monitoring/period";

/** 통신 로그 보관 기간(일, 오늘 포함) */
export const RTU_LOG_RETENTION_DAYS = 90;

/** 중복: 같은 주기 데이터를 두 번 받음(수집 단계에서 제외, SIM-002) */
export type RtuLogResult = "success" | "failure" | "duplicate";

/** "RTU-001" */
export const rtuName = (n: number) => `RTU-${String(n).padStart(3, "0")}`;

const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** 보관 기간의 첫날 */
export const oldestLogDay = (now: Date) =>
  periodKey("day", addDays(now, -(RTU_LOG_RETENTION_DAYS - 1)));

/**
 * 로그 조회 기간을 맞춘다. 기본은 오늘 하루.
 * 형식이 틀리거나 기간 전체가 보관 기간 밖이면 기본값, 끝이 오늘보다 뒤면 오늘, 시작이 보관 기간보다 앞이면 보관 첫날,
 * 시작이 끝보다 늦으면 시작을 끝과 같게.
 */
export function clampLogRange(
  from: string | null,
  to: string | null,
  now: Date,
): { from: string; to: string } {
  const today = periodKey("day", now);
  const oldest = oldestLogDay(now);
  const valid = (v: string | null) => (v && parsePeriod("day", v) ? v : null);
  let end = valid(to) ?? today;
  if (end > today) end = today;
  // 기간 전체가 보관 기간 밖이면 기본값(오늘)
  if (end < oldest) return { from: today, to: today };
  let start = valid(from) ?? end;
  if (start < oldest) start = oldest;
  if (start > end) start = end;
  return { from: start, to: end };
}

/** 응답시간 "180 ms", 실패는 "--" */
export const formatResponseMs = (ms: number | null) =>
  ms === null ? OLD_TEXT : `${formatNumber(ms, 0)} ms`;
