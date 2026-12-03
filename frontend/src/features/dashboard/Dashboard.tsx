"use client";

import { RefreshBar } from "@/components/layout";
import { PlantMap } from "./PlantMap";
import { PlantTable } from "./PlantTable";
import { DASHBOARD_REFRESH_MS, useDashboardPlants } from "./queries";
import { RecentAlarms } from "./RecentAlarms";
import { SummaryBand } from "./SummaryBand";

export function Dashboard() {
  return (
    <div className="flex flex-col gap-4">
      <DashboardRefresh />
      <SummaryBand />
      <div className="grid grid-cols-[minmax(0,1fr)_280px] gap-4 max-sm:grid-cols-1">
        <PlantMap />
        <RecentAlarms />
      </div>
      <PlantTable />
    </div>
  );
}

function DashboardRefresh() {
  const { dataUpdatedAt } = useDashboardPlants();
  return (
    <RefreshBar
      dataUpdatedAt={dataUpdatedAt}
      intervalMs={DASHBOARD_REFRESH_MS}
    />
  );
}
