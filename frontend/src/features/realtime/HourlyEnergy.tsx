"use client";

import { useMemo } from "react";
import { type ChartBar, EnergyBarFigure } from "@/components/charts";
import { Panel } from "@/components/ui";
import { formatKwh } from "@/lib/format";
import { hourBars, hourLabel } from "./hourly";

type HourlyEnergyProps = {
  hourlyKwh: readonly number[];
  /** 조회 시점(ms) */
  asOfMs: number;
};

/** 시간대별 발전량 (MON-015) */
export function HourlyEnergy({ hourlyKwh, asOfMs }: HourlyEnergyProps) {
  const bars = useMemo<ChartBar[]>(
    () =>
      hourBars(hourlyKwh, new Date(asOfMs)).map((b) => ({
        key: String(b.hour),
        label: hourLabel(b.hour),
        kwh: b.kwh,
        inProgress: b.inProgress,
        valueLabel: b.kwh === null ? "" : formatKwh(b.kwh),
      })),
    [hourlyKwh, asOfMs],
  );

  return (
    <Panel
      title="시간대별 발전량"
      actions={
        <span className="text-xs text-mu">
          단위 kWh · 점선 막대는 진행 중인 시간
        </span>
      }
    >
      <EnergyBarFigure bars={bars} title="시간대별 발전량" axisName="시간" />
    </Panel>
  );
}
