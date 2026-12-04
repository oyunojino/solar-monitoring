import type {
  Alarm,
  AlarmType,
  ControlItem,
  ControlResult,
  ControlSetting,
} from "@/api/types";
import type { StatusTone } from "@/components/ui";
import { formatNumber } from "@/lib/format";

const pad = (n: number) => String(n).padStart(2, "0");

/** "12.03 10:31:04". 올해가 아니면 "2025.12.03 10:31:04" */
export function formatEventTime(iso: string, now: Date): string {
  const d = new Date(iso);
  const date = `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return d.getFullYear() === now.getFullYear()
    ? `${date} ${time}`
    : `${d.getFullYear()}.${date} ${time}`;
}

/** 대상·내용: 인버터 이름, 발전소 단위면 내용(정전 감지 등) 또는 "발전소 전체" */
export const alarmTarget = (a: Alarm) =>
  a.inverterName ?? a.detail ?? "발전소 전체";

/** 조회 조건의 유형 순서(목업과 같음) */
export const ALARM_TYPE_ORDER: AlarmType[] = [
  "comm_loss",
  "grid_fault",
  "inverter_fault",
  "low_generation",
];

export const CONTROL_ITEM_LABEL: Record<ControlItem, string> = {
  active_power: "유효전력",
  reactive_power: "무효전력",
  power_factor: "역률",
  iv_scan: "IV 스캔",
  inverter_start: "기동",
  inverter_stop: "정지",
};

export const CONTROL_RESULT: Record<
  ControlResult,
  { label: string; tone: StatusTone }
> = {
  success: { label: "성공", tone: "ok" },
  completed: { label: "완료", tone: "ok" },
  failure: { label: "실패", tone: "critical" },
  timeout: { label: "시간초과", tone: "warning" },
};

export const CONTROL_RESULT_ORDER: ControlResult[] = [
  "success",
  "completed",
  "failure",
  "timeout",
];

/** "80 %", "10.0 kvar", "지상 0.95", "MPPT", 없으면 "-" */
export function formatSetting(s: ControlSetting): string {
  if (!s) return "-";
  switch (s.kind) {
    case "percent":
      return `${formatNumber(s.value, 0)} %`;
    case "kvar":
      return `${formatNumber(s.value, 1)} kvar`;
    case "power_factor":
      return `${s.mode === "lagging" ? "지상" : "진상"} ${formatNumber(s.value, 2)}`;
    case "mppt":
      return "MPPT";
  }
}
