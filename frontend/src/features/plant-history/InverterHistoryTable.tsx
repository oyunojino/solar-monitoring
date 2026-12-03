import type { InverterHistory } from "@/api/types";
import { type Column, DataTable, Panel } from "@/components/ui";
import { formatKw, formatKwh, formatPercent } from "@/lib/format";

/** 비교 막대 길이(%): 가장 많이 발전한 인버터 기준 */
export function energyShare(energyKwh: number, maxKwh: number): number {
  return maxKwh > 0
    ? Math.max(0, Math.min(100, (energyKwh / maxKwh) * 100))
    : 0;
}

function columns(maxKwh: number): Column<InverterHistory>[] {
  return [
    { key: "name", header: "인버터", align: "left", cell: (i) => i.name },
    {
      key: "energy",
      header: "발전량 (kWh)",
      cell: (i) => formatKwh(i.energyKwh),
    },
    {
      key: "max",
      header: "최대출력 (kW)",
      cell: (i) => formatKw(i.maxOutput.kw),
    },
    {
      key: "availability",
      header: "가동률 (%)",
      cell: (i) =>
        i.availabilityPercent === null
          ? "--"
          : formatPercent(i.availabilityPercent),
    },
    {
      key: "compare",
      header: "발전량 비교",
      align: "left",
      // 숫자는 발전량 열에 있으므로 막대는 보조 표시로 둔다.
      cell: (i) => (
        <div
          aria-hidden="true"
          className="h-2 w-40 rounded-sm bg-sf2 max-sm:w-24"
        >
          <div
            className="h-full rounded-sm bg-bar"
            style={{ width: `${energyShare(i.energyKwh, maxKwh)}%` }}
          />
        </div>
      ),
    },
  ];
}

/** 인버터별 발전량, 최대출력, 가동률 (PMON-010, 011, 013) */
export function InverterHistoryTable({
  inverters,
}: {
  inverters: readonly InverterHistory[];
}) {
  const maxKwh = Math.max(0, ...inverters.map((i) => i.energyKwh));
  return (
    <Panel
      title="인버터별 발전량 · 최대출력 · 가동률"
      actions={
        <span className="text-xs text-mu">
          가동률은 일사량 50 W/m² 이상 시간 기준, 통신 두절 구간 제외
        </span>
      }
    >
      <DataTable
        caption="인버터별 발전량"
        columns={columns(maxKwh)}
        rows={inverters}
        rowKey={(i) => i.id}
        empty="등록된 인버터가 없습니다."
      />
    </Panel>
  );
}
