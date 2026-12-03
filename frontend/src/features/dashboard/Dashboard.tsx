"use client";

import { PlantMap } from "./PlantMap";
import { PlantTable } from "./PlantTable";
import { RecentAlarms } from "./RecentAlarms";
import { RefreshBar } from "./RefreshBar";
import { SummaryBand } from "./SummaryBand";

export function Dashboard() {
  return (
    <div className="flex flex-col gap-4">
      <RefreshBar />
      <SummaryBand />
      <div className="grid grid-cols-[minmax(0,1fr)_280px] gap-4 max-sm:grid-cols-1">
        <PlantMap />
        <RecentAlarms />
      </div>
      <PlantTable />
    </div>
  );
}
