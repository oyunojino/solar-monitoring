"use client";

import dynamic from "next/dynamic";
import type { OperationPoint } from "@/api/types";
import { DataTable, EmptyState } from "@/components/ui";
import { formatClock } from "@/lib/format";
import { TREND_METRICS, trendRange, trendSpan, trendSummary } from "./trend";

const TrendLineChart = dynamic(
  () => import("@/components/charts/TrendLineChart"),
  {
    ssr: false,
    loading: () => <div className="h-[120px]" />,
  },
);

/** 최근 1시간 운전 추이 (CTL-007): 유효전력, 무효전력, 역률. 그래프마다 축 하나 */
export function OperationTrend({
  points,
}: {
  points: readonly OperationPoint[];
}) {
  if (!points.length)
    return <EmptyState>-- 수신된 데이터가 없습니다.</EmptyState>;
  return (
    <div>
      <div className="grid grid-cols-3 gap-x-5 gap-y-4 max-sm:grid-cols-1">
        {TREND_METRICS.map((m) => (
          <figure key={m.key} className="m-0 min-w-0">
            <figcaption className="flex justify-between gap-2 text-xs">
              <b>{m.label}</b>
              <span className="text-mu">{trendRange(m, points)}</span>
            </figcaption>
            <div
              role="img"
              aria-label={trendSummary(m, points)}
              className="mt-1 rounded-sm bg-sf2"
            >
              <TrendLineChart
                points={points.map((p) => ({
                  label: formatClock(p.at),
                  value: m.value(p),
                }))}
                format={(v) => `${m.format(v)}${m.unit ? ` ${m.unit}` : ""}`}
                range={m.range}
                axisDigits={m.range ? 2 : undefined}
              />
            </div>
          </figure>
        ))}
      </div>
      <p className="mt-2.5 text-xs text-mu">{trendSpan(points)} · 5분 간격</p>
      <details className="mt-3">
        <summary className="cursor-pointer text-mu">표로 보기</summary>
        <div className="mt-2">
          <DataTable<OperationPoint>
            caption="최근 1시간 운전 추이"
            columns={[
              {
                key: "at",
                header: "시각",
                align: "left",
                cell: (p) => formatClock(p.at),
              },
              ...TREND_METRICS.map((m) => ({
                key: m.key,
                header: m.unit ? `${m.label}(${m.unit})` : m.label,
                cell: (p: OperationPoint) => m.format(m.value(p)),
              })),
            ]}
            rows={points}
            rowKey={(p) => p.at}
          />
        </div>
      </details>
    </div>
  );
}
