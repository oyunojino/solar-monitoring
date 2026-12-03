/**
 * 알람 발생·해제 규칙 (기능 정의서 ALM-001, ALM-004).
 * 수집 서비스가 같은 규칙으로 알람을 만든다. 가짜 API와 테스트가 이 함수를 쓴다.
 */

/** 정상 상태가 이만큼 유지되면 해제한다(자체 설정 값). */
export const ALARM_RESOLVE_MINUTES = 10;

/** 대상(발전소 또는 인버터)과 유형 하나의 알람 상태 */
export type AlarmState =
  | { phase: "idle" }
  | { phase: "active"; occurredAt: Date; normalSince: Date | null };

export type AlarmEvent =
  | { kind: "occurred"; at: Date }
  | { kind: "resolved"; occurredAt: Date; at: Date };

export const IDLE: AlarmState = { phase: "idle" };

/**
 * 관찰 하나를 반영한다.
 * - 이상이고 알람이 없으면 발생. 해제 전에는 다시 만들지 않는다.
 * - 알람 중 정상이면 정상 시작 시각을 기억하고, 10분 이상 유지되면 해제한다.
 * - 알람 중 다시 이상이면 정상 시작 시각을 지운다.
 */
export function observe(
  state: AlarmState,
  abnormal: boolean,
  at: Date,
): { state: AlarmState; event: AlarmEvent | null } {
  if (state.phase === "idle") {
    return abnormal
      ? {
          state: { phase: "active", occurredAt: at, normalSince: null },
          event: { kind: "occurred", at },
        }
      : { state, event: null };
  }
  if (abnormal) {
    return { state: { ...state, normalSince: null }, event: null };
  }
  const normalSince = state.normalSince ?? at;
  if (at.getTime() - normalSince.getTime() >= ALARM_RESOLVE_MINUTES * 60_000) {
    return {
      state: IDLE,
      event: { kind: "resolved", occurredAt: state.occurredAt, at },
    };
  }
  return { state: { ...state, normalSince }, event: null };
}

/** 시간순 관찰을 모두 반영해 알람 목록(발생·해제 시각)을 만든다. */
export function trackAlarms(
  observations: readonly { at: Date; abnormal: boolean }[],
): { occurredAt: Date; resolvedAt: Date | null }[] {
  const alarms: { occurredAt: Date; resolvedAt: Date | null }[] = [];
  let state = IDLE;
  for (const o of observations) {
    const result = observe(state, o.abnormal, o.at);
    state = result.state;
    if (result.event?.kind === "occurred") {
      alarms.push({ occurredAt: result.event.at, resolvedAt: null });
    } else if (result.event?.kind === "resolved") {
      alarms[alarms.length - 1].resolvedAt = result.event.at;
    }
  }
  return alarms;
}
