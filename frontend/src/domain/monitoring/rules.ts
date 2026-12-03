/**
 * 실시간 모니터링 판정·집계 규칙 (기능 정의서 MON-006 ~ MON-016).
 * 가짜 API가 이 함수로 응답을 계산한다. 백엔드에서는 같은 규칙과 테스트 케이스를 Java로 옮긴다.
 */
import type { AlarmType } from "@/api/types";

/* ---------- 기준값 (정의서 판정 기준표, 자체 설정 값 포함) ---------- */

export const THRESHOLDS = {
  /** 정전: 10V 이하 */
  outageVoltageV: 10,
  /** 선간전압 380V±38V */
  lineVoltage: { nominal: 380, tolerance: 38 },
  /** 상전압 220V±13V */
  phaseVoltage: { nominal: 220, tolerance: 13 },
  /** 통신: 데이터 기준시간 15분 내 주기통신 2개 이상 */
  commWindowMinutes: 15,
  commMinCount: 2,
  /** 운영: DC 전류 0.5A 초과 */
  runningDcCurrentA: 0.5,
  /** 5분 구간 발전량 0.1kWh 이상이면 집계(설정 변경 가능) */
  intervalEnergyMinKwh: 0.1,
  /** 전압 평균에 넣는 최소값 10V */
  voltageMinV: 10,
} as const;

/* ---------- MON-006 계통 상태 ---------- */

export type VoltageType = "line" | "phase";
export type GridStatus = "normal" | "outage" | "abnormal_voltage";

/**
 * 계통 상태. 전압은 MON-012 평균 전압(10V 이상 값의 평균)을 쓴다.
 * 10V 이상 값이 하나도 없으면(0 또는 null) 정전이다.
 */
export function gridStatus(
  voltageV: number | null,
  type: VoltageType = "line",
): GridStatus {
  if (voltageV === null || voltageV <= THRESHOLDS.outageVoltageV)
    return "outage";
  const { nominal, tolerance } =
    type === "line" ? THRESHOLDS.lineVoltage : THRESHOLDS.phaseVoltage;
  return Math.abs(voltageV - nominal) <= tolerance
    ? "normal"
    : "abnormal_voltage";
}

/* ---------- MON-007 통신 상태 ---------- */

export type CommStatus = "normal" | "abnormal";

/** 데이터 기준시간부터 15분 안에 주기통신을 2개 이상 정상 수신했으면 정상 */
export function commStatus(
  receivedAt: readonly Date[],
  referenceTime: Date,
): CommStatus {
  const from = referenceTime.getTime() - THRESHOLDS.commWindowMinutes * 60_000;
  const count = receivedAt.filter((t) => {
    const ms = t.getTime();
    return ms > from && ms <= referenceTime.getTime();
  }).length;
  return count >= THRESHOLDS.commMinCount ? "normal" : "abnormal";
}

/* ---------- MON-008 운영 상태 ---------- */

export type OperationStatus = "running" | "stopped" | "old";

/** DC 전류 0.5A 초과면 운영중, 이하면 정지, 통신 비정상이면 OLD */
export function operationStatus(
  comm: CommStatus,
  dcCurrentA: number | null,
): OperationStatus {
  if (comm === "abnormal") return "old";
  return (dcCurrentA ?? 0) > THRESHOLDS.runningDcCurrentA
    ? "running"
    : "stopped";
}

/* ---------- MON-009 / MON-016 최대출력 ---------- */

export type TimedValue = { at: Date; value: number };

/** 최대값과 발생 시각. 같은 값이면 처음 시각. 값이 없으면 0과 null */
export function maxWithFirstTime(series: readonly TimedValue[]): {
  value: number;
  at: Date | null;
} {
  let best: TimedValue | null = null;
  for (const point of series) {
    if (
      !best ||
      point.value > best.value ||
      (point.value === best.value && point.at < best.at)
    ) {
      best = point;
    }
  }
  return best ? { value: best.value, at: best.at } : { value: 0, at: null };
}

/* ---------- MON-010 / MON-015 발전량 ---------- */

/** 집계 대상 5분 구간인지 */
export const isCountedInterval = (
  kwh: number,
  minKwh: number = THRESHOLDS.intervalEnergyMinKwh,
) => kwh >= minKwh;

/** 5분 구간 발전량 합. 기준 미만 구간은 빼고, 반올림 전 원값으로 더한다. */
export function sumCountedEnergy(
  intervalsKwh: readonly number[],
  minKwh: number = THRESHOLDS.intervalEnergyMinKwh,
): number {
  return intervalsKwh.reduce(
    (sum, kwh) => (isCountedInterval(kwh, minKwh) ? sum + kwh : sum),
    0,
  );
}

/** 시간대별 발전량 (MON-015). 0~23시 구간별 합 */
export function hourlyEnergy(
  intervals: readonly TimedValue[],
  minKwh: number = THRESHOLDS.intervalEnergyMinKwh,
): number[] {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const { at, value } of intervals) {
    if (isCountedInterval(value, minKwh)) hours[at.getHours()] += value;
  }
  return hours;
}

/* ---------- MON-011 발전시간 ---------- */

/** 발전시간(시간) = 발전량 ÷ 발전소 용량 */
export function generationHours(energyKwh: number, capacityKw: number): number {
  return capacityKw > 0 ? energyKwh / capacityKw : 0;
}

/** "N시간 M분"(초 반올림). 0이면 "0" */
export function formatGenerationTime(hours: number): string {
  const totalMinutes = Math.round(Math.max(hours, 0) * 60);
  if (totalMinutes === 0) return "0";
  return `${Math.floor(totalMinutes / 60)}시간 ${totalMinutes % 60}분`;
}

/* ---------- MON-012 전압 / MON-013 전류 ---------- */

export type PhaseValues = { r: number; s: number; t: number };

/** 전체 인버터 R, S, T 전압 중 10V 이상 값의 평균. 없으면 0 */
export function averageVoltage(inverters: readonly PhaseValues[]): number {
  const values = inverters
    .flatMap(({ r, s, t }) => [r, s, t])
    .filter((v) => v >= THRESHOLDS.voltageMinV);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

/** 인버터별 R, S, T 전류 평균을 구해 모두 더한다. */
export function totalCurrent(inverters: readonly PhaseValues[]): number {
  return inverters.reduce((sum, { r, s, t }) => sum + (r + s + t) / 3, 0);
}

/* ---------- 인버터 상태 (표의 상태 열) ---------- */

export type InverterStatus =
  "fault" | "comm_loss" | "low_generation" | "stopped" | "ok" | "old";

type InverterAlarmType = Extract<
  AlarmType,
  "inverter_fault" | "comm_loss" | "low_generation"
>;
const ALARM_PRIORITY: readonly InverterAlarmType[] = [
  "inverter_fault",
  "comm_loss",
  "low_generation",
];

/**
 * 통신 비정상이면 OLD → 해제되지 않은 알람이 있으면 가장 높은 등급의 유형
 * → DC 전류 0.5A 이하면 정지 → 정상
 */
export function inverterStatus(
  comm: CommStatus,
  activeAlarmTypes: readonly AlarmType[],
  dcCurrentA: number,
): InverterStatus {
  if (comm === "abnormal") return "old";
  const alarm = ALARM_PRIORITY.find((t) => activeAlarmTypes.includes(t));
  if (alarm === undefined) {
    return dcCurrentA > THRESHOLDS.runningDcCurrentA ? "ok" : "stopped";
  }
  return alarm === "inverter_fault" ? "fault" : alarm;
}
