"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ApiError } from "@/api/client";
import { RefreshBar } from "@/components/layout";
import { EmptyState, ErrorState, Loading, Panel, Tabs } from "@/components/ui";
import { LOW_MODULE_RATIO } from "@/domain/mlpe/rules";
import {
  fitLayout,
  type MlpeParams,
  parseMlpeParams,
  toMlpeSearch,
} from "./conditions";
import { ConditionBar } from "./ConditionBar";
import { MlpeSummary } from "./MlpeSummary";
import { ModuleTrend } from "./ModuleTrend";
import {
  MLPE_REFRESH_MS,
  useMlpeHistory,
  useMlpeLayout,
  useMlpePlants,
  useMlpeRealtime,
} from "./queries";
import {
  moduleValues,
  type MlpeTab,
  periodText,
  summarize,
  zoneViews,
} from "./view";
import { ZoneGrid } from "./ZoneGrid";

/** MLPE 정보 (MLPE-001 ~ 007). 실시간·이력 탭 */
export function MlpePage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [now] = useState(() => new Date());
  const [bars, setBars] = useState(true);
  const plants = useMlpePlants();
  const parsed = plants.data ? parseMlpeParams(search, plants.data, now) : null;
  const layout = useMlpeLayout(parsed?.plantId);
  const params = parsed && fitLayout(parsed, layout.data);
  const realtime = useMlpeRealtime(params?.plantId, params?.tab === "realtime");
  const history = useMlpeHistory(
    params?.plantId,
    params?.unit ?? "day",
    params?.date ?? "",
    params?.tab === "history",
  );

  // 주소를 실제 조건으로 맞춘다(기본 발전소·날짜·첫 모듈).
  const fixed = params && layout.data ? toMlpeSearch(params) : null;
  const current = search.toString();
  useEffect(() => {
    if (fixed && fixed !== current)
      router.replace(`${pathname}?${fixed}`, { scroll: false });
  }, [fixed, current, router, pathname]);

  const data = params?.tab === "realtime" ? realtime : history;
  const view = useMemo(() => {
    if (!params || !layout.data || !data.data) return null;
    const values = moduleValues(layout.data, data.data);
    return {
      zones: zoneViews(layout.data, values, params.tab, params.stringNo),
      summary: summarize(layout.data, data.data, values),
    };
  }, [params, layout.data, data.data]);

  if (plants.isPending) return <Loading />;
  if (plants.isError) return <ErrorState onRetry={() => plants.refetch()} />;
  if (!params) {
    return (
      <Panel>
        <EmptyState>MLPE가 설치된 발전소가 없습니다.</EmptyState>
      </Panel>
    );
  }

  const go = (p: MlpeParams) =>
    router.push(`${pathname}?${toMlpeSearch(p)}`, { scroll: false });
  const replace = (p: MlpeParams) =>
    router.replace(`${pathname}?${toMlpeSearch(p)}`, { scroll: false });
  const failed = layout.isError ? layout : data.isError ? data : null;

  return (
    <div className="flex flex-col gap-4">
      {params.tab === "realtime" && (
        <RefreshBar
          dataUpdatedAt={realtime.dataUpdatedAt}
          intervalMs={MLPE_REFRESH_MS}
        />
      )}
      <Tabs<MlpeTab>
        label="MLPE 보기"
        items={[
          { key: "realtime", label: "실시간" },
          { key: "history", label: "이력" },
        ]}
        value={params.tab}
        onChange={(tab) => go({ ...params, tab })}
      >
        <div className="flex flex-col gap-4">
          <ConditionBar
            plants={plants.data}
            params={params}
            layout={layout.data}
            now={now}
            bars={bars}
            onBarsChange={setBars}
            onChange={go}
          />
          {failed ? (
            <ErrorState
              message={
                failed.error instanceof ApiError
                  ? failed.error.message
                  : undefined
              }
              onRetry={() => failed.refetch()}
            />
          ) : !view ? (
            <Loading />
          ) : (
            <>
              <MlpeSummary
                tab={params.tab}
                summary={view.summary}
                measuredAt={realtime.data?.measuredAt ?? null}
                periodLabel={`${periodText(params.unit, params.date)}${history.data?.inProgress ? " · 진행 중" : ""}`}
              />
              <Panel
                title="구역별 모듈"
                actions={
                  <span className="text-xs text-mu">
                    {params.tab === "realtime"
                      ? "정격 대비 현재 출력 %"
                      : "선택 기간 실발전량 kWh"}{" "}
                    · ▼ 출력 낮음(구역 평균의 {LOW_MODULE_RATIO * 100}% 미만)
                  </span>
                }
              >
                <ZoneGrid
                  zones={view.zones}
                  bars={bars}
                  selectedId={params.moduleId}
                  onSelect={(moduleId) => replace({ ...params, moduleId })}
                />
              </Panel>
              {params.moduleId && (
                <ModuleTrend
                  plantId={params.plantId}
                  moduleId={params.moduleId}
                  unit={params.tab === "realtime" ? "realtime" : params.unit}
                  date={params.date}
                />
              )}
            </>
          )}
        </div>
      </Tabs>
    </div>
  );
}
