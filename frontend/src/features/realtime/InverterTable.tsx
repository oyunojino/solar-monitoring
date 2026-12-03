import type { InverterRealtime, InverterStatus } from "@/api/types";
import { type Column, DataTable, Panel, StatusBadge } from "@/components/ui";
import {
  formatClock,
  formatCurrent,
  formatKw,
  formatKwh,
  formatNumber,
  formatVoltage,
} from "@/lib/format";
import { INVERTER_STATUS } from "./labels";

const DASH = "--";
const orDash = <T,>(value: T | null, format: (v: T) => string) =>
  value === null ? DASH : format(value);

/** 요약에 쓰는 순서: 정상 먼저, 그다음 심각한 순 */
const SUMMARY_ORDER: InverterStatus[] = [
  "ok",
  "fault",
  "comm_loss",
  "low_generation",
  "stopped",
  "old",
];

/** "정상 8 · 발전 저하 1 · OLD 1". 0대인 상태는 뺀다. */
export function inverterSummary(
  inverters: readonly InverterRealtime[],
): string {
  return SUMMARY_ORDER.flatMap((status) => {
    const n = inverters.filter((i) => i.status === status).length;
    return n ? [`${INVERTER_STATUS[status].label} ${n}`] : [];
  }).join(" · ");
}

const COLUMNS: Column<InverterRealtime>[] = [
  { key: "name", header: "인버터", align: "left", cell: (i) => i.name },
  {
    key: "status",
    header: "상태",
    align: "left",
    cell: (i) => (
      <StatusBadge tone={INVERTER_STATUS[i.status].tone}>
        {INVERTER_STATUS[i.status].label}
      </StatusBadge>
    ),
  },
  {
    key: "output",
    header: "현재 출력 (kW)",
    cell: (i) => orDash(i.outputKw, formatKw),
  },
  {
    key: "voltage",
    header: "전압 (V)",
    cell: (i) => orDash(i.voltageV, formatVoltage),
  },
  {
    key: "current",
    header: "전류 (A)",
    cell: (i) => orDash(i.currentA, formatCurrent),
  },
  {
    key: "temperature",
    header: "온도 (℃)",
    cell: (i) => orDash(i.temperatureC, (v) => formatNumber(v, 1)),
  },
  {
    key: "max",
    header: "금일 최대출력 (kW)",
    cell: (i) => orDash(i.todayMaxOutput, (m) => formatKw(m.kw)),
  },
  {
    key: "maxAt",
    header: "발생 시각",
    cell: (i) =>
      i.todayMaxOutput?.at ? formatClock(i.todayMaxOutput.at) : DASH,
  },
  {
    key: "cumulative",
    header: "누적발전량 (kWh)",
    cell: (i) => orDash(i.cumulativeEnergyKwh, formatKwh),
  },
  {
    key: "received",
    header: "수신·비고",
    align: "left",
    cell: (i) => {
      if (!i.lastReceivedAt) return "수신 기록 없음";
      const at = formatClock(i.lastReceivedAt, { seconds: true });
      return i.commStatus === "normal" ? at : `마지막 수신 ${at}`;
    },
  },
];

/** 인버터 상태, 실시간 계측값, 최대출력, 누적발전량 (MON-001, 002, 016, 017) */
export function InverterTable({
  inverters,
}: {
  inverters: readonly InverterRealtime[];
}) {
  return (
    <Panel
      title="인버터 상태 · 최대출력 · 누적발전량"
      actions={
        <span className="text-xs text-mu">
          {inverterSummary(inverters)} · 누적발전량은 설치 이후 기준
        </span>
      }
    >
      <DataTable
        caption="인버터 현황"
        columns={COLUMNS}
        rows={inverters}
        rowKey={(i) => i.id}
        empty="등록된 인버터가 없습니다."
      />
    </Panel>
  );
}
