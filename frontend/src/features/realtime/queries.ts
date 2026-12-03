"use client";

import { getPlantRealtime, getPlants } from "@/api/plants";
import { useBusinessQuery } from "@/features/business";

/** 실시간 모니터링 자동 갱신 주기 */
export const REALTIME_REFRESH_MS = 60_000;

export const usePlantList = () => useBusinessQuery(["plants"], getPlants);

export const usePlantRealtime = (plantId: string | undefined) =>
  useBusinessQuery(
    ["plants", plantId, "realtime"],
    () => getPlantRealtime(plantId!),
    {
      enabled: plantId !== undefined,
      refetchInterval: REALTIME_REFRESH_MS,
    },
  );
