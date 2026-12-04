/**
 * 시뮬레이터 상태 (SIM-001 ~ 003). 데이터 생성(sim.ts)이 이 상태를 읽어 정지, 날씨, 이상 상황을 반영한다.
 * 가짜 API 메모리에만 둔다(새로고침하면 모두 실행 중, 날씨 자동, 주입 없음).
 * 이 파일은 다른 가짜 데이터 모듈을 가져오지 않는다(순환 참조 방지).
 */
import type {
  InjectionTarget,
  InjectionType,
  SimWeather,
} from "@/domain/simulator/rules";

/** 정지 구간. toMs가 null이면 아직 정지 중 */
export type SimStop = { fromMs: number; toMs: number | null };
export type SimWeatherChange = { kind: SimWeather; sinceMs: number };
export type SimInjection = {
  id: string;
  plantId: string;
  target: InjectionTarget;
  type: InjectionType;
  startMs: number;
  endMs: number;
  requestedBy: string;
};

type PlantState = { stops: SimStop[]; weather: SimWeatherChange[] };

const plants = new Map<string, PlantState>();
let injections: SimInjection[] = [];
let injectionNo = 0;

const stateOf = (plantId: string): PlantState => {
  let s = plants.get(plantId);
  if (!s) plants.set(plantId, (s = { stops: [], weather: [] }));
  return s;
};

export function resetSimState() {
  plants.clear();
  injections = [];
  injectionNo = 0;
}

export const simStops = (plantId: string): readonly SimStop[] =>
  plants.get(plantId)?.stops ?? [];

/** 지금 실행 중인지와 마지막으로 시작·정지한 시각(처음부터 실행 중이면 null) */
export function runState(plantId: string): {
  running: boolean;
  sinceMs: number | null;
} {
  const last = simStops(plantId).at(-1);
  if (!last) return { running: true, sinceMs: null };
  return last.toMs === null
    ? { running: false, sinceMs: last.fromMs }
    : { running: true, sinceMs: last.toMs };
}

export function stopSim(plantId: string, nowMs: number) {
  if (runState(plantId).running)
    stateOf(plantId).stops.push({ fromMs: nowMs, toMs: null });
}
export function startSim(plantId: string, nowMs: number) {
  const last = stateOf(plantId).stops.at(-1);
  if (last && last.toMs === null) last.toMs = nowMs;
}

/** 수신 시각이 정지 구간 안인지 */
export const isStoppedAt = (plantId: string, ms: number) =>
  simStops(plantId).some(
    (s) => ms >= s.fromMs && (s.toMs === null || ms < s.toMs),
  );

export function setSimWeather(
  plantId: string,
  kind: SimWeather,
  nowMs: number,
) {
  stateOf(plantId).weather.push({ kind, sinceMs: nowMs });
}
/** 그 시각에 적용되는 날씨. 자동이면 null */
export function weatherAt(
  plantId: string,
  ms: number,
): Exclude<SimWeather, "auto"> | null {
  const list = plants.get(plantId)?.weather ?? [];
  let kind: SimWeather = "auto";
  for (const w of list) if (w.sinceMs <= ms) kind = w.kind;
  return kind === "auto" ? null : kind;
}
/** 지금 설정된 날씨 */
export const currentWeather = (plantId: string): SimWeather =>
  plants.get(plantId)?.weather.at(-1)?.kind ?? "auto";

export function addInjection(i: Omit<SimInjection, "id">): SimInjection {
  const injection = { ...i, id: `inj-${++injectionNo}` };
  injections.push(injection);
  return injection;
}
export const allInjections = (): readonly SimInjection[] => injections;
export const injectionsOf = (plantId: string) =>
  injections.filter((i) => i.plantId === plantId);

/** 슬롯(ms)에 걸린 그 발전소 주입 */
export const activeInjections = (plantId: string, ms: number) =>
  injections.filter(
    (i) => i.plantId === plantId && ms >= i.startMs && ms < i.endMs,
  );
