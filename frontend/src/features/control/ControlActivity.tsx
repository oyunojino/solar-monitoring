"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { getControls } from "@/api/controls";
import type { InverterControlStatus } from "@/api/types";
import { buttonClass, ErrorState, Loading, Panel, Tabs } from "@/components/ui";
import { periodKey } from "@/domain/monitoring/period";
import { useBusinessQuery } from "@/features/business";
import { ControlTable } from "@/features/history/ControlTable";
import { OperationTrend } from "./OperationTrend";

/** 최근 제어 이력 건수 */
export const RECENT_CONTROL_LIMIT = 10;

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

/** 선택 인버터의 최근 제어 이력 표 */
function RecentControls({
  plantId,
  inverterId,
}: {
  plantId: string;
  inverterId: string;
}) {
  const recent = useRecentControls(plantId, inverterId, true);
  const [now] = useState(() => new Date());
  if (recent.isPending) return <Loading />;
  if (recent.isError) return <ErrorState onRetry={() => recent.refetch()} />;
  return (
    <ControlTable
      records={recent.data.items.slice(0, RECENT_CONTROL_LIMIT)}
      now={now}
      hideTarget
      height="normal"
    />
  );
}

export type ActivityTab = {
  key: string;
  label: string;
  render: () => ReactNode;
};

/**
 * 인버터 아래 탭 영역. 화면별 탭 뒤에 최근 제어 이력 탭을 붙이고,
 * 아래에 [전체 이력 보기]를 둔다. 제어 화면과 IV 스캔 화면이 함께 쓴다.
 */
export function InverterActivity({
  label,
  plantId,
  inverter,
  tabs,
}: {
  label: string;
  plantId: string;
  inverter: InverterControlStatus;
  tabs: readonly ActivityTab[];
}) {
  const [tab, setTab] = useState(tabs[0]?.key ?? "history");
  const all: ActivityTab[] = [
    ...tabs,
    {
      key: "history",
      label: `제어 이력 (최근 ${RECENT_CONTROL_LIMIT}건)`,
      render: () => (
        <RecentControls plantId={plantId} inverterId={inverter.id} />
      ),
    },
  ];
  const current = all.find((t) => t.key === tab) ?? all[0];
  return (
    <Panel aria-label={label} className="pt-2">
      <Tabs
        label={label}
        items={all.map(({ key, label }) => ({ key, label }))}
        value={current.key}
        onChange={setTab}
      >
        {current.render()}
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

/** 최근 1시간 운전 추이 (CTL-007)와 최근 제어 이력 */
export function ControlActivity({
  plantId,
  inverter,
}: {
  plantId: string;
  inverter: InverterControlStatus;
}) {
  return (
    <InverterActivity
      label="운전 추이와 제어 이력"
      plantId={plantId}
      inverter={inverter}
      tabs={[
        {
          key: "trend",
          label: "최근 1시간 운전 추이",
          render: () => <OperationTrend points={inverter.trend} />,
        },
      ]}
    />
  );
}
