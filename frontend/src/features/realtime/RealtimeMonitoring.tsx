"use client";

import { RefreshBar } from "@/components/layout";
import { EmptyState, ErrorState, Loading, Panel } from "@/components/ui";
import { HourlyEnergy } from "./HourlyEnergy";
import { InverterTable } from "./InverterTable";
import { MetricBand } from "./MetricBand";
import { PlantBar } from "./PlantBar";
import { REALTIME_REFRESH_MS, usePlantRealtime } from "./queries";
import { StatusRow } from "./StatusRow";
import { useSelectedPlant } from "./useSelectedPlant";

export function RealtimeMonitoring() {
  const { list, selected, select } = useSelectedPlant();
  const realtime = usePlantRealtime(selected?.id);

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!selected) {
    return (
      <Panel>
        <EmptyState>볼 수 있는 발전소가 없습니다.</EmptyState>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <RefreshBar
        dataUpdatedAt={realtime.dataUpdatedAt}
        intervalMs={REALTIME_REFRESH_MS}
      />
      <section
        aria-label="발전소 상태"
        className="flex flex-col gap-4 rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
      >
        <PlantBar
          plants={list.data}
          selectedId={selected.id}
          onSelect={select}
          realtime={realtime.data}
        />
        {realtime.data && <StatusRow realtime={realtime.data} />}
      </section>
      {realtime.isPending ? (
        <Loading />
      ) : realtime.isError ? (
        <ErrorState onRetry={() => realtime.refetch()} />
      ) : (
        <>
          <MetricBand realtime={realtime.data} />
          <HourlyEnergy
            hourlyKwh={realtime.data.hourlyEnergyKwh}
            asOfMs={realtime.dataUpdatedAt}
          />
          <InverterTable inverters={realtime.data.inverters} />
        </>
      )}
    </div>
  );
}
