"use client";

import Link from "next/link";
import type { PlantSnapshot } from "@/api/types";
import {
  DataTable,
  ErrorState,
  Loading,
  Panel,
  StatusBadge,
  type Column,
} from "@/components/ui";
import { formatKw, formatKwh, formatPercent } from "@/lib/format";
import { realtimePath } from "./PlantMap";
import { useDashboardPlants } from "./queries";
import {
  PLANT_STATUS_LABEL,
  PLANT_STATUS_TONE,
  plantStatus,
  sortPlantsByStatus,
  utilizationPercent,
} from "./rules";

const isOld = (p: PlantSnapshot) => p.commStatus === "abnormal";

const COLUMNS: Column<PlantSnapshot>[] = [
  {
    key: "status",
    header: "상태",
    align: "left",
    cell: (p) => {
      const status = plantStatus(p);
      return (
        <StatusBadge tone={PLANT_STATUS_TONE[status]}>
          {PLANT_STATUS_LABEL[status]}
        </StatusBadge>
      );
    },
  },
  {
    key: "name",
    header: "발전소",
    align: "left",
    cell: (p) => (
      <Link
        href={realtimePath(p.id)}
        className="font-semibold text-tx hover:text-ac hover:underline"
      >
        {p.name}
      </Link>
    ),
  },
  { key: "region", header: "위치", align: "left", cell: (p) => p.region },
  {
    key: "capacity",
    header: "설비용량 (kW)",
    cell: (p) => formatKw(p.capacityKw),
  },
  {
    key: "output",
    header: "현재 출력 (kW)",
    cell: (p) => formatKw(p.currentOutputKw, { old: isOld(p) }),
  },
  {
    key: "energy",
    header: "금일 발전량 (kWh)",
    cell: (p) => formatKwh(p.todayEnergyKwh, { old: isOld(p) }),
  },
  {
    key: "utilization",
    header: "이용률 (%)",
    cell: (p) =>
      formatPercent(utilizationPercent(p.todayEnergyKwh ?? 0, p.capacityKw), {
        old: isOld(p),
      }),
  },
];

/** 발전소 현황 표 (DASH-004): 이상 발전소 우선 정렬 */
export function PlantTable() {
  const { data, isPending, isError, refetch } = useDashboardPlants();

  return (
    <Panel
      title="발전소 현황"
      actions={<span className="text-xs text-mu">이상 발전소 우선 정렬</span>}
    >
      {isPending ? (
        <Loading />
      ) : isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : (
        <DataTable
          caption="발전소 현황"
          columns={COLUMNS}
          rows={sortPlantsByStatus(data.plants)}
          rowKey={(p) => p.id}
          height="normal"
          empty="볼 수 있는 발전소가 없습니다."
        />
      )}
    </Panel>
  );
}
