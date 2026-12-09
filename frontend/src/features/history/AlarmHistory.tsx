"use client";

import { ApiError } from "@/api/client";
import { ErrorState, Loading, Pagination, Panel, Tabs } from "@/components/ui";
import {
  type HistoryParams,
  type HistoryTab,
  switchTab,
  toHistorySearch,
} from "./conditions";
import { AckPanel } from "./AckPanel";
import { AlarmTable } from "./AlarmTable";
import { ControlTable } from "./ControlTable";
import { HistoryFilters } from "./HistoryFilters";
import { useAlarmPage, useControlPage } from "./queries";
import { useHistoryParams } from "./useHistoryParams";

/** 알람/제어 이력 (HIS-001, ALM-002) */
export function AlarmHistory() {
  const { params, plants, canSeeControls, now, apply, replace, loading } =
    useHistoryParams();
  const alarms = useAlarmPage(params);
  const controls = useControlPage(params);

  if (loading) return <Loading />;
  if (plants.isError) return <ErrorState onRetry={() => plants.refetch()} />;
  if (!params || !plants.data) return <Loading />;

  const list = params.tab === "alarm" ? alarms : controls;
  const selected = alarms.data?.items.find((a) => a.id === params.alarmId);
  const submit = (p: HistoryParams) =>
    toHistorySearch(p) === toHistorySearch(params)
      ? list.refetch()
      : apply({ ...p, alarmId: "" });
  const tabs: { key: HistoryTab; label: string }[] = [
    { key: "alarm", label: "알람 이력" },
    ...(canSeeControls
      ? [{ key: "control" as const, label: "제어 이력" }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <HistoryFilters
        key={toHistorySearch(params)}
        applied={params}
        plants={plants.data}
        now={now}
        inverterName={
          controls.data?.items.find((c) => c.inverterId === params.inverterId)
            ?.inverterName
        }
        onSubmit={submit}
      />
      <Panel>
        <Tabs
          label="이력 구분"
          items={tabs}
          value={params.tab}
          onChange={(tab) => apply(switchTab(params, tab))}
        >
          {list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorState
              message={
                list.error instanceof ApiError ? list.error.message : undefined
              }
              onRetry={() => list.refetch()}
            />
          ) : (
            <>
              {params.tab === "alarm" && alarms.data && (
                <AlarmTable
                  alarms={alarms.data.items}
                  now={now}
                  selection={
                    canSeeControls
                      ? {
                          selectedId: params.alarmId || null,
                          onSelect: (a) =>
                            replace({ ...params, alarmId: a.id }),
                        }
                      : undefined
                  }
                />
              )}
              {params.tab === "control" && controls.data && (
                <ControlTable records={controls.data.items} now={now} />
              )}
              <Pagination
                page={list.data.page}
                size={list.data.size}
                total={list.data.total}
                onChange={(page) => apply({ ...params, page, alarmId: "" })}
              />
            </>
          )}
        </Tabs>
      </Panel>
      {params.tab === "alarm" && canSeeControls && (
        <AckPanel
          selectedId={params.alarmId}
          alarm={selected ?? null}
          loading={alarms.isFetching}
          now={now}
        />
      )}
    </div>
  );
}
