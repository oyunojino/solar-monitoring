"use client";

import { ApiError } from "@/api/client";
import { EmptyState, ErrorState, Loading, Panel } from "@/components/ui";
import { conditionsQuery, type HistoryConditions } from "./conditions";
import { ExcelButton } from "./ExcelButton";
import { HistoryChart } from "./HistoryChart";
import { HistorySummary } from "./HistorySummary";
import { InverterHistoryTable } from "./InverterHistoryTable";
import { QueryBar } from "./QueryBar";
import { usePlantHistory } from "./queries";
import { useHistoryConditions } from "./useHistoryConditions";

/** 발전소 모니터링 - 발전 조회 (PMON-001 ~ 014) */
export function PlantMonitoring() {
  const { list, applied, now, apply } = useHistoryConditions();
  const history = usePlantHistory(applied);

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!applied) {
    return (
      <Panel>
        <EmptyState>볼 수 있는 발전소가 없습니다.</EmptyState>
      </Panel>
    );
  }

  // 같은 조건으로 다시 누르면 새로 받는다(진행 중인 기간 갱신).
  const submit = (c: HistoryConditions) =>
    conditionsQuery(c) === conditionsQuery(applied)
      ? history.refetch()
      : apply(c);

  return (
    <div className="flex flex-col gap-4">
      <QueryBar
        key={conditionsQuery(applied)}
        plants={list.data}
        applied={applied}
        now={now}
        onSubmit={submit}
        actions={<ExcelButton history={history.data} />}
      />
      {history.isPending ? (
        <Loading />
      ) : history.isError ? (
        <Panel>
          <ErrorState
            message={
              history.error instanceof ApiError
                ? history.error.message
                : undefined
            }
            onRetry={() => history.refetch()}
          />
        </Panel>
      ) : (
        <>
          <HistorySummary history={history.data} />
          <HistoryChart history={history.data} />
          <InverterHistoryTable inverters={history.data.inverters} />
        </>
      )}
    </div>
  );
}
