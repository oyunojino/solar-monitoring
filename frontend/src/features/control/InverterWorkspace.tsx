"use client";

import type { ReactNode } from "react";
import type {
  InverterControlStatus,
  PlantControl as PlantControlData,
} from "@/api/types";
import { RefreshBar } from "@/components/layout";
import { EmptyState, ErrorState, Loading, Panel } from "@/components/ui";
import { PlantBar } from "@/features/realtime/PlantBar";
import { useSelectedPlant } from "@/features/realtime/useSelectedPlant";
import { InverterCommList } from "./InverterCommList";
import { OperationStatus } from "./OperationStatus";
import { CONTROL_REFRESH_MS, usePlantControl } from "./queries";
import { useSelectedInverter } from "./useSelectedInverter";

export type WorkspaceContext = {
  plantId: string;
  control: PlantControlData;
  inverter: InverterControlStatus;
};

/**
 * 발전소 선택·위치·날씨, 인버터 통신상태, 운전 현황 (CTL-003 ~ 005, IVS-001 ~ 003).
 * 운전 현황 아래는 화면마다 다르게 children으로 받는다.
 */
export function InverterWorkspace({
  children,
}: {
  children: (ctx: WorkspaceContext) => ReactNode;
}) {
  const { list, selected: plant, select: selectPlant } = useSelectedPlant();
  const control = usePlantControl(plant?.id);
  const { selected: inverter, select } = useSelectedInverter(
    plant?.id,
    control.data?.inverters,
  );

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!plant) {
    return (
      <Panel>
        <EmptyState>볼 수 있는 발전소가 없습니다.</EmptyState>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <RefreshBar
        dataUpdatedAt={control.dataUpdatedAt}
        intervalMs={CONTROL_REFRESH_MS}
      />
      <section
        aria-label="발전소"
        className="rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
      >
        <PlantBar
          plants={list.data}
          selectedId={plant.id}
          onSelect={selectPlant}
          realtime={control.data}
        />
      </section>
      {control.isPending ? (
        <Loading />
      ) : control.isError ? (
        <ErrorState onRetry={() => control.refetch()} />
      ) : !inverter ? (
        <Panel>
          <EmptyState>이 발전소에는 인버터가 없습니다.</EmptyState>
        </Panel>
      ) : (
        <div className="grid grid-cols-[280px_minmax(0,1fr)] items-start gap-4 max-lg:grid-cols-1">
          <InverterCommList
            inverters={control.data.inverters}
            selectedId={inverter.id}
            onSelect={select}
          />
          <div className="flex min-w-0 flex-col gap-4">
            <OperationStatus inverter={inverter} />
            {children({ plantId: plant.id, control: control.data, inverter })}
          </div>
        </div>
      )}
    </div>
  );
}
