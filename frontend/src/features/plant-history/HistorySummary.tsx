import type { ReactNode } from "react";
import type { PlantHistory } from "@/api/types";
import { StatCell, StatGrid, StatGridCell } from "@/components/ui";
import { formatKw, formatKwh } from "@/lib/format";
import {
  averageNote,
  comparisonNote,
  comparisonTitle,
  comparisonValue,
  cumulativeNote,
  formatDateTime,
  peakNote,
  peakTitle,
  periodLabel,
} from "./labels";

type Cell = { label: string; value: ReactNode; unit: string; note: string };

/** 요약 (PMON-002 ~ 008, 012). 일간 5칸, 월간·년간 6칸 */
export function HistorySummary({ history: h }: { history: PlantHistory }) {
  const cells: Cell[] = [
    {
      label: "총 발전량",
      value: formatKwh(h.totalEnergyKwh),
      unit: "kWh",
      note: periodLabel(h),
    },
    {
      label: comparisonTitle(h),
      value: comparisonValue(h),
      unit: "%",
      note: comparisonNote(h),
    },
    ...(h.dailyAverage
      ? [
          {
            label: "일 평균 발전량",
            value:
              h.dailyAverage.energyKwh === null
                ? "--"
                : formatKwh(h.dailyAverage.energyKwh),
            unit: "kWh",
            note: averageNote(h),
          },
        ]
      : []),
    {
      label: peakTitle(h),
      value: formatKwh(h.peak.energyKwh),
      unit: "kWh",
      note: peakNote(h),
    },
    {
      label: "최대 출력",
      value: formatKw(h.maxOutput.kw),
      unit: "kW",
      note: formatDateTime(h.maxOutput.at),
    },
    {
      label: "누적발전량",
      value: formatKwh(h.cumulativeEnergyKwh),
      unit: "kWh",
      note: cumulativeNote(h),
    },
  ];

  return (
    <section aria-label="조회 요약" className="rounded-[10px] bg-sf py-[22px]">
      <StatGrid columns={cells.length === 5 ? 5 : 6}>
        {cells.map((c) => (
          <StatGridCell key={c.label}>
            <StatCell
              size="sm"
              label={c.label}
              value={c.value}
              unit={c.unit}
              note={c.note}
            />
          </StatGridCell>
        ))}
      </StatGrid>
    </section>
  );
}
