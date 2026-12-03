"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { DataTable, Panel } from "@/components/ui";
import { formatKwh } from "@/lib/format";
import { type HourBar, hourBars, hourLabel, hourlySummary } from "./hourly";

const EnergyBarChart = dynamic(() => import("./EnergyBarChart"), {
  ssr: false,
  loading: () => <div className="h-60 min-w-[520px]" />,
});

type HourlyEnergyProps = {
  hourlyKwh: readonly number[];
  /** 조회 시점(ms) */
  asOfMs: number;
};

/** 시간대별 발전량 (MON-015) */
export function HourlyEnergy({ hourlyKwh, asOfMs }: HourlyEnergyProps) {
  const bars = useMemo(
    () => hourBars(hourlyKwh, new Date(asOfMs)),
    [hourlyKwh, asOfMs],
  );
  const rows = bars.filter((b) => b.kwh !== null);

  return (
    <Panel
      title="시간대별 발전량"
      actions={
        <span className="text-xs text-mu">
          단위 kWh · 점선 막대는 진행 중인 시간
        </span>
      }
    >
      <figure className="m-0">
        <div
          role="img"
          aria-label={hourlySummary(bars)}
          className="overflow-x-auto"
        >
          <EnergyBarChart bars={bars} />
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-mu">표로 보기</summary>
          <div className="mt-2">
            <DataTable<HourBar>
              caption="시간대별 발전량"
              columns={[
                {
                  key: "hour",
                  header: "시간",
                  align: "left",
                  cell: (b) => hourLabel(b.hour),
                },
                {
                  key: "kwh",
                  header: "발전량(kWh)",
                  cell: (b) =>
                    `${formatKwh(b.kwh)}${b.inProgress ? " (진행 중)" : ""}`,
                },
              ]}
              rows={rows}
              rowKey={(b) => String(b.hour)}
            />
          </div>
        </details>
      </figure>
    </Panel>
  );
}
