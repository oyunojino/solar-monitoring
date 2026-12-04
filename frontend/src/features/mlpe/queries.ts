"use client";

import {
  getMlpeHistory,
  getMlpeLayout,
  getMlpePlants,
  getMlpeRealtime,
  getMlpeTrend,
} from "@/api/mlpe";
import type { MlpeTrendUnit, PeriodUnit } from "@/api/types";
import { useBusinessQuery } from "@/features/business";

/** 실시간 갱신 주기(1분, MLPE-005) */
export const MLPE_REFRESH_MS = 60_000;

export const useMlpePlants = () =>
  useBusinessQuery(["mlpe", "plants"], getMlpePlants);

export const useMlpeLayout = (plantId: string | undefined) =>
  useBusinessQuery(["mlpe", plantId, "layout"], () => getMlpeLayout(plantId!), {
    enabled: plantId !== undefined,
    staleTime: Infinity,
  });

export const useMlpeRealtime = (
  plantId: string | undefined,
  enabled: boolean,
) =>
  useBusinessQuery(
    ["mlpe", plantId, "realtime"],
    () => getMlpeRealtime(plantId!),
    {
      enabled: plantId !== undefined && enabled,
      refetchInterval: MLPE_REFRESH_MS,
    },
  );

export const useMlpeHistory = (
  plantId: string | undefined,
  unit: PeriodUnit,
  date: string,
  enabled: boolean,
) =>
  useBusinessQuery(
    ["mlpe", plantId, "history", unit, date],
    () => getMlpeHistory(plantId!, unit, date),
    {
      enabled: plantId !== undefined && enabled,
    },
  );

/** 모듈 상세 추이. 실시간은 1분마다 갱신 */
export const useMlpeTrend = (
  plantId: string | undefined,
  moduleId: string,
  unit: MlpeTrendUnit,
  date: string,
) =>
  useBusinessQuery(
    ["mlpe", plantId, "trend", moduleId, unit, unit === "realtime" ? "" : date],
    () =>
      getMlpeTrend(
        plantId!,
        moduleId,
        unit,
        unit === "realtime" ? undefined : date,
      ),
    {
      enabled: plantId !== undefined && moduleId !== "",
      refetchInterval: unit === "realtime" ? MLPE_REFRESH_MS : false,
    },
  );
