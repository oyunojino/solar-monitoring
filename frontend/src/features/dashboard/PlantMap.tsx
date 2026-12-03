"use client";

import Link from "next/link";
import type { PlantSnapshot } from "@/api/types";
import { ErrorState, Loading, Panel, StatusIcon, cn } from "@/components/ui";
import {
  KOREA_OUTLINE_PATH,
  MAP_HEIGHT,
  MAP_WIDTH,
  toMapPercent,
} from "./map-projection";
import { useDashboardPlants } from "./queries";
import {
  PLANT_STATUS_LABEL,
  PLANT_STATUS_TONE,
  plantStatus,
  sortPlantsByStatus,
} from "./rules";

const TONE_CLASS = {
  ok: "text-ok",
  warning: "text-wa",
  critical: "text-cr",
  old: "text-old",
  info: "text-ac",
  neutral: "text-mu",
} as const;

export const realtimePath = (plantId: string) =>
  `/realtime?plant=${encodeURIComponent(plantId)}`;

const shortName = (name: string) => name.replace(/발전소$/, "");

function Marker({ plant }: { plant: PlantSnapshot }) {
  const status = plantStatus(plant);
  const tone = PLANT_STATUS_TONE[status];
  const { left, top } = toMapPercent(plant.latitude, plant.longitude);
  return (
    <Link
      href={realtimePath(plant.id)}
      aria-label={`${plant.name} ${PLANT_STATUS_LABEL[status]}`}
      // 위치는 좌표에서 계산한 값이라 style로 넘긴다.
      style={{ left: `${left}%`, top: `${top}%` }}
      className={cn(
        "absolute flex min-h-[30px] -translate-x-1/2 -translate-y-1/2 items-center gap-[5px] rounded-md border-[1.5px] border-current bg-sf px-2 text-xs font-semibold whitespace-nowrap",
        "hover:z-10 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac",
        TONE_CLASS[tone],
      )}
    >
      <StatusIcon tone={tone} size={14} />
      {shortName(plant.name)}
      <span className="max-sm:hidden">· {PLANT_STATUS_LABEL[status]}</span>
    </Link>
  );
}

/** 발전소 지도 (DASH-003): 간략 윤곽 위에 위치와 상태 표시 */
export function PlantMap() {
  const { data, isPending, isError, refetch } = useDashboardPlants();

  return (
    <Panel title="발전소 지도">
      <div className="relative h-[470px] overflow-hidden rounded-md bg-sf2 max-sm:h-[400px]">
        {isPending ? (
          <Loading />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} />
        ) : (
          <div
            className="relative mx-auto h-full"
            style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}
          >
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              className="absolute inset-0 size-full"
            >
              <path
                d={KOREA_OUTLINE_PATH}
                fill="var(--sf)"
                stroke="var(--mu)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {/* 상태가 심각한 발전소가 위에 오도록 정상부터 그린다. */}
            {sortPlantsByStatus(data.plants)
              .reverse()
              .map((p) => (
                <Marker key={p.id} plant={p} />
              ))}
          </div>
        )}
        <span className="absolute right-3 bottom-2 text-xs text-mu">
          지도는 개략 위치 표시
        </span>
      </div>
    </Panel>
  );
}
