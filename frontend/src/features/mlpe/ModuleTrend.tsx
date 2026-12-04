"use client";

import dynamic from "next/dynamic";
import type { MlpeTrend, MlpeTrendPoint, MlpeTrendUnit } from "@/api/types";
import { ApiError } from "@/api/client";
import { DataTable, ErrorState, Loading, Panel } from "@/components/ui";
import { useMlpeTrend } from "./queries";
import {
  metricCaption,
  metricSummary,
  pointLabel,
  TREND_METRICS,
  trendSpan,
} from "./trend";

const TrendLineChart = dynamic(
  () => import("@/components/charts/TrendLineChart"),
  {
    ssr: false,
    loading: () => <div className="h-[120px]" />,
  },
);

function TrendFigures({ trend }: { trend: MlpeTrend }) {
  const kind = trend.unit === "realtime" ? "line" : "bar";
  const labels = trend.points.map((p) => pointLabel(p, trend.unit));
  return (
    <div>
      <div className="grid grid-cols-3 gap-x-5 gap-y-4 max-lg:grid-cols-1">
        {TREND_METRICS.map((m) => (
          <figure key={m.key} className="m-0 min-w-0">
            <figcaption className="flex flex-wrap justify-between gap-x-2 text-xs">
              <b>
                {m.label} ({m.unit})
              </b>
              <span className="text-mu">{metricCaption(trend.points, m)}</span>
            </figcaption>
            <div
              role="img"
              aria-label={metricSummary(trend, m)}
              className="mt-1 rounded-sm bg-sf2"
            >
              <TrendLineChart
                kind={kind}
                points={trend.points.map((p, i) => ({
                  label: labels[i],
                  value: p[m.key],
                }))}
                format={(v) => `${m.format(v)} ${m.unit}`}
              />
            </div>
            <p className="mt-1 text-[11px] text-mu">{m.note}</p>
          </figure>
        ))}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-mu">표로 보기</summary>
        <div className="mt-2">
          <DataTable<MlpeTrendPoint>
            caption={`${trend.moduleId} 계측 상세 추이`}
            columns={[
              {
                key: "label",
                header: trend.unit === "realtime" ? "계측 시각" : "구간",
                align: "left",
                cell: (p) => pointLabel(p, trend.unit),
              },
              ...TREND_METRICS.map((m) => ({
                key: m.key,
                header: `${m.label}(${m.unit})`,
                cell: (p: MlpeTrendPoint) => m.format(p[m.key]),
              })),
            ]}
            rows={trend.points}
            rowKey={(p) => p.start}
            height="short"
          />
        </div>
      </details>
    </div>
  );
}

/** 모듈별 계측 상세 추이 (MLPE-003, 006) */
export function ModuleTrend({
  plantId,
  moduleId,
  unit,
  date,
}: {
  plantId: string;
  moduleId: string;
  unit: MlpeTrendUnit;
  date: string;
}) {
  const trend = useMlpeTrend(plantId, moduleId, unit, date);
  return (
    <Panel
      title={`모듈 ${moduleId} 계측 상세 추이`}
      actions={
        trend.data && (
          <span className="text-xs text-mu">{trendSpan(trend.data)}</span>
        )
      }
    >
      {trend.isPending ? (
        <Loading />
      ) : trend.isError ? (
        <ErrorState
          message={
            trend.error instanceof ApiError ? trend.error.message : undefined
          }
          onRetry={() => trend.refetch()}
        />
      ) : (
        <TrendFigures trend={trend.data} />
      )}
    </Panel>
  );
}
