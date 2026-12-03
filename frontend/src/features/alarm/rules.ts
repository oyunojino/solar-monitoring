import type { AlarmLevel, AlarmType } from "@/api/types";
import type { StatusTone } from "@/components/ui";

/** 알람 유형별 등급 (ALM-004): 긴급(계통 이상, 인버터 고장), 경고(통신 두절), 정보(발전 저하) */
export const ALARM_LEVEL_BY_TYPE: Record<AlarmType, AlarmLevel> = {
  grid_fault: "critical",
  inverter_fault: "critical",
  comm_loss: "warning",
  low_generation: "info",
};

export const ALARM_TYPE_LABEL: Record<AlarmType, string> = {
  grid_fault: "계통 이상",
  inverter_fault: "인버터 고장",
  comm_loss: "통신 두절",
  low_generation: "발전 저하",
};

export const ALARM_LEVEL_LABEL: Record<AlarmLevel, string> = {
  critical: "긴급",
  warning: "경고",
  info: "정보",
};

export const ALARM_LEVEL_TONE: Record<AlarmLevel, StatusTone> = {
  critical: "critical",
  warning: "warning",
  info: "info",
};
