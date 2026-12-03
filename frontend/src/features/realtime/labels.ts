import type {
  GridStatus,
  InverterStatus,
  OperationStatus,
  PlantRealtime,
} from "@/api/types";
import type { StatusTone } from "@/components/ui";
import { formatVoltage } from "@/lib/format";

type Badge = { tone: StatusTone; label: string; note: string };

const VOLTAGE_NAME = { line: "선간전압", phase: "상전압" } as const;

/** 계통 상태 (MON-006). 통신 비정상이면 판정할 수 없어 OLD */
export function gridBadge(rt: PlantRealtime): Badge {
  const status: GridStatus | null = rt.grid.status;
  if (status === null)
    return { tone: "old", label: "OLD", note: "통신 비정상" };
  const note = `${VOLTAGE_NAME[rt.plant.voltageType]} ${formatVoltage(rt.grid.voltageV)} V`;
  const map: Record<GridStatus, Omit<Badge, "note">> = {
    normal: { tone: "ok", label: "정상" },
    outage: { tone: "critical", label: "정전" },
    abnormal_voltage: { tone: "warning", label: "전압 이상" },
  };
  return { ...map[status], note };
}

/** 통신 상태 (MON-007) */
export function commBadge(rt: PlantRealtime): Badge {
  return rt.comm.status === "normal"
    ? { tone: "ok", label: "정상", note: "15분 내 주기통신 정상" }
    : { tone: "old", label: "비정상", note: "15분 내 주기통신 2개 미만" };
}

const OPERATION: Record<OperationStatus, Badge> = {
  running: { tone: "ok", label: "운영중", note: "DC 전류 0.5 A 초과" },
  stopped: { tone: "neutral", label: "정지", note: "DC 전류 0.5 A 이하" },
  old: { tone: "old", label: "OLD", note: "통신 비정상" },
};

/** 운영 상태 (MON-008) */
export const operationBadge = (rt: PlantRealtime): Badge =>
  OPERATION[rt.operation.status];

export const INVERTER_STATUS: Record<
  InverterStatus,
  { tone: StatusTone; label: string }
> = {
  ok: { tone: "ok", label: "정상" },
  fault: { tone: "critical", label: "고장" },
  comm_loss: { tone: "warning", label: "통신 두절" },
  low_generation: { tone: "info", label: "발전 저하" },
  stopped: { tone: "neutral", label: "정지" },
  old: { tone: "old", label: "OLD" },
};

/** "10시 40분 발생" */
export function occurredAtText(iso: string | null): string {
  if (!iso) return "발생 없음";
  const d = new Date(iso);
  return `${d.getHours()}시 ${d.getMinutes()}분 발생`;
}
