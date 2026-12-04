/**
 * MLPE 정보 규칙 (MLPE-001 ~ 007).
 * 저발전: 같은 구역 평균의 70% 미만(MLPE-007). 실시간은 현재 출력, 이력은 기간 발전량으로 판정한다.
 * 표시: 모듈 kWh 소수 둘째, 발전소 합계 kWh·kW 소수 첫째(MON-009, 010), 최대출력 W 정수, % 소수 첫째(MON-014).
 */
import { formatNumber, OLD_TEXT } from "@/lib/format";

/** 저발전 기준: 구역 평균의 70% 미만 */
export const LOW_MODULE_RATIO = 0.7;

export type ModuleValue = { id: string; zoneId: string; value: number };

/** 구역별 평균 */
export function zoneAverages(
  values: readonly ModuleValue[],
): Map<string, number> {
  const sums = new Map<string, { sum: number; n: number }>();
  for (const v of values) {
    const s = sums.get(v.zoneId) ?? { sum: 0, n: 0 };
    s.sum += v.value;
    s.n += 1;
    sums.set(v.zoneId, s);
  }
  return new Map([...sums].map(([k, s]) => [k, s.sum / s.n]));
}

/**
 * 저발전 모듈 id. 구역 평균이 0이면(밤, 발전 없음) 그 구역은 판정하지 않는다.
 */
export function lowModules(values: readonly ModuleValue[]): Set<string> {
  const avg = zoneAverages(values);
  return new Set(
    values
      .filter((v) => {
        const a = avg.get(v.zoneId) ?? 0;
        return a > 0 && v.value < a * LOW_MODULE_RATIO;
      })
      .map((v) => v.id),
  );
}

/** 최고 모듈(같은 값이면 앞 모듈). 모두 0이면 null */
export function topModule(values: readonly ModuleValue[]): ModuleValue | null {
  let best: ModuleValue | null = null;
  for (const v of values)
    if (v.value > 0 && (!best || v.value > best.value)) best = v;
  return best;
}

/** 발전량(MLPE-003): 계측 출력(W)의 시간 적분. 계측 간격(분)마다 출력 × 시간 */
export const integrateEnergyKwh = (
  powersW: readonly number[],
  intervalMin: number,
) => powersW.reduce((s, w) => s + (w * intervalMin) / 60, 0) / 1000;

/** 실발전량(MLPE-003): 계측 누적 전력량(Wh)의 구간 차이 */
export const meterDeltaKwh = (startWh: number, endWh: number) =>
  Math.max(0, endWh - startWh) / 1000;

/** 정격 대비 현재 출력 % (MLPE-005) */
export const percentOfRated = (powerW: number, ratedW: number) =>
  ratedW > 0 ? (powerW / ratedW) * 100 : 0;

/** 이력 막대 길이(0~1): 보이는 모듈 중 최고 발전량 대비 */
export const barRatio = (value: number, max: number) =>
  max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

export const formatModuleKwh = (v: number | null) =>
  v === null ? OLD_TEXT : formatNumber(v, 2);
export const formatModuleW = (v: number | null) =>
  v === null ? OLD_TEXT : formatNumber(v, 0);
export const formatRatedPercent = (v: number | null) =>
  v === null ? OLD_TEXT : formatNumber(v, 1);

/** "M01" */
export const moduleName = (no: number) => `M${String(no).padStart(2, "0")}`;
