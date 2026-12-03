"use client";

import dynamic from "next/dynamic";
import { DataTable } from "@/components/ui";
import { formatKwh } from "@/lib/format";
import type { ChartBar } from "./types";

const EnergyBarChart = dynamic(() => import("./EnergyBarChart"), {
  ssr: false,
  loading: () => <div className="h-60 min-w-[520px]" />,
});

type EnergyBarFigureProps = {
  bars: readonly ChartBar[];
  /** 표 이름, 요약 앞머리: "시간대별 발전량" */
  title: string;
  /** 표의 첫 열 이름: "시간", "일", "월" */
  axisName: string;
};

/** 스크린리더용 요약. 값이 있는 막대만 읽는다. */
export function chartSummary(title: string, bars: readonly ChartBar[]): string {
  const parts = bars
    .filter((b) => b.kwh !== null && (b.kwh > 0 || b.inProgress))
    .map(
      (b) => `${b.label} ${formatKwh(b.kwh)}${b.inProgress ? "(진행 중)" : ""}`,
    );
  return parts.length
    ? `${title}(kWh): ${parts.join(", ")}`
    : `${title}: 아직 발전량이 없습니다.`;
}

/** 발전량 막대 차트 + 요약(이미지 이름) + 접을 수 있는 표 */
export function EnergyBarFigure({
  bars,
  title,
  axisName,
}: EnergyBarFigureProps) {
  const rows = bars.filter((b) => b.kwh !== null);
  return (
    <figure className="m-0">
      <div
        role="img"
        aria-label={chartSummary(title, bars)}
        className="overflow-x-auto"
      >
        <EnergyBarChart bars={bars} />
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-mu">표로 보기</summary>
        <div className="mt-2">
          <DataTable<ChartBar>
            caption={title}
            columns={[
              {
                key: "label",
                header: axisName,
                align: "left",
                cell: (b) => b.label,
              },
              {
                key: "kwh",
                header: "발전량(kWh)",
                cell: (b) =>
                  `${formatKwh(b.kwh)}${b.inProgress ? " (진행 중)" : ""}`,
              },
            ]}
            rows={rows}
            rowKey={(b) => b.key}
          />
        </div>
      </details>
    </figure>
  );
}
