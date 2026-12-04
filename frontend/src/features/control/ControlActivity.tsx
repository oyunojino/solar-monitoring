"use client";

import Link from "next/link";
import { useState } from "react";
import { getControls } from "@/api/controls";
import type { InverterControlStatus } from "@/api/types";
import { buttonClass, ErrorState, Loading, Panel, Tabs } from "@/components/ui";
import { periodKey } from "@/domain/monitoring/period";
import { useBusinessQuery } from "@/features/business";
import { ControlTable } from "@/features/history/ControlTable";
import { OperationTrend } from "./OperationTrend";

/** 최근 제어 이력 건수 */
export const RECENT_CONTROL_LIMIT = 10;

type Tab = "trend" | "history";

const yearAgo = (d: Date) =>
  new Date(d.getFullYear() - 1, d.getMonth(), d.getDate() + 1);

/** 선택 인버터의 최근 제어 이력 (HIS-001) */
function useRecentControls(
  plantId: string,
  inverterId: string,
  enabled: boolean,
) {
  return useBusinessQuery(
    ["controls", "recent", inverterId],
    (businessId) => {
      const now = new Date();
      return getControls({
        businessId,
        from: periodKey("day", yearAgo(now)),
        to: periodKey("day", now),
        plantId,
        inverterId,
      });
    },
    { enabled },
  );
}

export const controlHistoryHref = (plantId: string, inverterId: string) =>
  `/history?${new URLSearchParams({ tab: "control", plant: plantId, inverter: inverterId })}`;

/** 최근 1시간 운전 추이 (CTL-007)와 최근 제어 이력 */
export function ControlActivity({
  plantId,
  inverter,
}: {
  plantId: string;
  inverter: InverterControlStatus;
}) {
  const [tab, setTab] = useState<Tab>("trend");
  const recent = useRecentControls(plantId, inverter.id, tab === "history");
  const [now] = useState(() => new Date());

  return (
    <Panel aria-label="운전 추이와 제어 이력" className="pt-2">
      <Tabs<Tab>
        label="운전 추이와 제어 이력"
        items={[
          { key: "trend", label: "최근 1시간 운전 추이" },
          {
            key: "history",
            label: `제어 이력 (최근 ${RECENT_CONTROL_LIMIT}건)`,
          },
        ]}
        value={tab}
        onChange={setTab}
      >
        {tab === "trend" ? (
          <OperationTrend points={inverter.trend} />
        ) : recent.isPending ? (
          <Loading />
        ) : recent.isError ? (
          <ErrorState onRetry={() => recent.refetch()} />
        ) : (
          <ControlTable
            records={recent.data.items.slice(0, RECENT_CONTROL_LIMIT)}
            now={now}
            hideTarget
            height="normal"
          />
        )}
      </Tabs>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ln pt-3">
        <span className="text-xs text-mu">선택 인버터 {inverter.name}</span>
        <Link
          href={controlHistoryHref(plantId, inverter.id)}
          className={buttonClass()}
        >
          전체 이력 보기
        </Link>
      </div>
    </Panel>
  );
}
