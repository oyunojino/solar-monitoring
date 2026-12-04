"use client";

import { getPoints } from "@/api/equipment";
import type { PointFilter } from "@/domain/equipment/points";
import { useBusinessQuery } from "@/features/business";

/** 설비 포인트 갱신 주기(1분) */
export const POINTS_REFRESH_MS = 60_000;

export const usePlantPoints = (plantId: string | undefined, f: PointFilter) =>
  useBusinessQuery(
    ["plants", plantId, "points", f.deviceId, f.status, f.q],
    () => getPoints({ plantId: plantId!, ...f }),
    {
      enabled: plantId !== undefined,
      refetchInterval: POINTS_REFRESH_MS,
      placeholderData: (prev) => prev,
    },
  );
