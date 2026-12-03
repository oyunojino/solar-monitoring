"use client";

import { useMemo } from "react";
import type { PlantHistory } from "@/api/types";
import { EnergyBarFigure } from "@/components/charts";
import { Panel } from "@/components/ui";
import { CHART_AXIS, CHART_TITLE, historyBars } from "./chart";
import { periodLabel } from "./labels";

/** 기간 발전량 차트 (PMON-009) */
export function HistoryChart({ history: h }: { history: PlantHistory }) {
  const bars = useMemo(() => historyBars(h), [h]);
  const title = CHART_TITLE[h.unit];
  const note = [
    periodLabel(h),
    "단위 kWh",
    h.inProgress && "점선 막대는 진행 중인 기간",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Panel
      title={title}
      actions={<span className="text-xs text-mu">{note}</span>}
    >
      <EnergyBarFigure
        bars={bars}
        title={title}
        axisName={CHART_AXIS[h.unit]}
      />
    </Panel>
  );
}
