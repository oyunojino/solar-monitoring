/**
 * 시뮬레이터 (SIM-001 ~ 003). 가짜 API와 화면이 함께 쓴다.
 * - 계측 주기는 5분 고정(가짜 데이터 기준). 설정은 백엔드 시뮬레이터에서 한다.
 * - 날씨 조건은 바꾼 시각 이후 일사량에만 반영한다.
 * - 이상 상황 주입: 장애(출력 0, 인버터 고장 알람), 지연(수신 멈춤 → 끝나면 밀린 데이터 수신),
 *   중복 데이터(RTU 로그에 "중복", 수집 단계에서 제외되어 계측값은 그대로). 지속 시간 1~60분.
 * - 알람 시각: 통신 두절은 수신이 멈추고 10분 뒤 판정(15분에 2건 미만), 해제는 정상 후 10분 유지.
 */

/** 데이터 생성 주기(초). 가짜 데이터는 5분 계측 기준 */
export const DATA_INTERVAL_SEC = 300;

export type SimWeather = "auto" | "맑음" | "구름많음" | "흐림" | "비";
export const SIM_WEATHERS: readonly SimWeather[] = [
  "auto",
  "맑음",
  "구름많음",
  "흐림",
  "비",
];
export const SIM_WEATHER_LABEL: Record<SimWeather, string> = {
  auto: "자동(기본)",
  맑음: "맑음",
  구름많음: "구름많음",
  흐림: "흐림",
  비: "비",
};
/** 날씨를 고정할 때 쓰는 날씨 계수(가짜 데이터 날씨 구간의 가운데 값) */
export const WEATHER_FACTOR: Record<Exclude<SimWeather, "auto">, number> = {
  맑음: 0.96,
  구름많음: 0.85,
  흐림: 0.68,
  비: 0.38,
};

export type InjectionType = "fault" | "delay" | "duplicate";
export const INJECTION_TYPES: readonly InjectionType[] = [
  "fault",
  "delay",
  "duplicate",
];
export const INJECTION_TYPE_LABEL: Record<InjectionType, string> = {
  fault: "장애",
  delay: "지연",
  duplicate: "중복 데이터",
};

/** 주입 대상: 인버터 번호(1부터) 또는 RTU */
export type InjectionTarget =
  { kind: "inverter"; inverter: number } | { kind: "rtu" };

/** 장애는 인버터에만 */
export const typesFor = (target: InjectionTarget): InjectionType[] =>
  target.kind === "rtu" ? ["delay", "duplicate"] : [...INJECTION_TYPES];

export const DURATION_LIMITS = [1, 60] as const;

/** 지속 시간(분) 검사: 1~60 정수 */
export function checkDuration(
  text: string,
): { ok: true; minutes: number } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: false, error: "지속 시간을 입력하세요." };
  const [min, max] = DURATION_LIMITS;
  if (!/^\d+$/.test(t) || Number(t) < min || Number(t) > max)
    return { ok: false, error: `${min}~${max}분 사이 정수로 입력하세요.` };
  return { ok: true, minutes: Number(t) };
}

export type InjectionStatus = "running" | "ended";
export const INJECTION_STATUS_LABEL: Record<InjectionStatus, string> = {
  running: "진행",
  ended: "종료",
};
export const injectionStatus = (
  endMs: number,
  nowMs: number,
): InjectionStatus => (nowMs < endMs ? "running" : "ended");

/** 통신 두절 판정까지(분): 마지막 수신 뒤 10분이면 15분 안 수신이 2건 미만 */
export const COMM_LOSS_DETECT_MIN = 10;
/** 알람 해제 유지 시간(분) */
export const ALARM_RELEASE_MIN = 10;

const MINUTE = 60_000;

/**
 * 수신이 [fromMs, toMs) 동안 멈췄을 때 통신 두절 알람 구간.
 * 판정 전에 수신이 돌아오면 알람이 없다. toMs가 null이면 아직 멈춘 상태.
 */
export function commLossWindow(
  fromMs: number,
  toMs: number | null,
): { occurredMs: number; resolvedMs: number | null } | null {
  const occurredMs = fromMs + COMM_LOSS_DETECT_MIN * MINUTE;
  if (toMs !== null && toMs <= occurredMs) return null;
  return {
    occurredMs,
    resolvedMs: toMs === null ? null : toMs + ALARM_RELEASE_MIN * MINUTE,
  };
}

/** 장애 알람 구간: 시작에 발생, 끝나고 10분 유지 후 해제 */
export const faultWindow = (fromMs: number, toMs: number) => ({
  occurredMs: fromMs,
  resolvedMs: toMs + ALARM_RELEASE_MIN * MINUTE,
});

/** 주입 대상 이름: "INV-04", "RTU" */
export const targetName = (t: InjectionTarget, rtuName = "RTU") =>
  t.kind === "rtu" ? rtuName : `INV-${String(t.inverter).padStart(2, "0")}`;
