import type { PlantSnapshot } from "@/api/types";
import type { StatusTone } from "@/components/ui";

/** 대시보드 발전소 상태 */
export type PlantStatus = "critical" | "warning" | "old" | "ok";

export const PLANT_STATUS_LABEL: Record<PlantStatus, string> = {
  critical: "긴급",
  warning: "경고",
  old: "OLD",
  ok: "정상",
};

export const PLANT_STATUS_TONE: Record<PlantStatus, StatusTone> = {
  critical: "critical",
  warning: "warning",
  old: "old",
  ok: "ok",
};

/**
 * 발전소 상태 판정
 * - 통신 비정상(MON-007)이면 OLD
 * - 아니면 해제되지 않은 알람 중 가장 높은 등급(긴급 > 경고)
 * - 정보 등급(발전 저하)만 있거나 알람이 없으면 정상
 */
export function plantStatus(
  plant: Pick<PlantSnapshot, "commStatus" | "activeAlarmLevels">,
) {
  if (plant.commStatus === "abnormal") return "old" satisfies PlantStatus;
  if (plant.activeAlarmLevels.includes("critical"))
    return "critical" satisfies PlantStatus;
  if (plant.activeAlarmLevels.includes("warning"))
    return "warning" satisfies PlantStatus;
  return "ok" satisfies PlantStatus;
}

const STATUS_ORDER: Record<PlantStatus, number> = {
  critical: 0,
  warning: 1,
  old: 2,
  ok: 3,
};

/** 이상 발전소 우선 정렬 (DASH-004): 긴급 → 경고 → OLD → 정상, 같은 상태는 발전소 이름순 */
export function sortPlantsByStatus<T extends PlantSnapshot>(
  plants: readonly T[],
): T[] {
  return [...plants].sort(
    (a, b) =>
      STATUS_ORDER[plantStatus(a)] - STATUS_ORDER[plantStatus(b)] ||
      a.name.localeCompare(b.name, "ko"),
  );
}

/** 이용률(%) (MON-014): 당일 발전량(kWh) ÷ (설비용량(kW) × 24h) × 100 */
export function utilizationPercent(
  todayEnergyKwh: number,
  capacityKw: number,
): number {
  if (!(capacityKw > 0)) return 0;
  return (todayEnergyKwh / (capacityKw * 24)) * 100;
}

export type DashboardSummary = {
  /** 전체 발전소 설비용량 합 */
  totalCapacityKw: number;
  plantCount: number;
  /** 통신 비정상(OLD) 발전소 수. 출력·발전량 합계에서 뺀다. */
  oldCount: number;
  /** 통신 정상 발전소의 현재 출력 합 */
  currentOutputKw: number;
  /** 통신 정상 발전소의 당일 발전량 합 */
  todayEnergyKwh: number;
  /** 설비용량 대비 현재 출력 비율(%) (DASH-001). 분모는 통신 정상 발전소의 설비용량 */
  outputRatioPercent: number;
};

/** 전체 현황 요약 (DASH-001). 합계는 반올림 전 원값으로 계산한다. */
export function summarizePlants(
  plants: readonly PlantSnapshot[],
): DashboardSummary {
  let totalCapacityKw = 0;
  let liveCapacityKw = 0;
  let currentOutputKw = 0;
  let todayEnergyKwh = 0;
  let oldCount = 0;

  for (const p of plants) {
    totalCapacityKw += p.capacityKw;
    if (p.commStatus === "abnormal") {
      oldCount += 1;
      continue;
    }
    liveCapacityKw += p.capacityKw;
    currentOutputKw += p.currentOutputKw ?? 0;
    todayEnergyKwh += p.todayEnergyKwh ?? 0;
  }

  return {
    totalCapacityKw,
    plantCount: plants.length,
    oldCount,
    currentOutputKw,
    todayEnergyKwh,
    outputRatioPercent:
      liveCapacityKw > 0 ? (currentOutputKw / liveCapacityKw) * 100 : 0,
  };
}
