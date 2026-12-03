"use client";

import { getDashboardPlants } from "@/api/dashboard";
import { useBusinessQuery } from "@/features/business";

/** 대시보드 자동 갱신 주기 */
export const DASHBOARD_REFRESH_MS = 60_000;

export const useDashboardPlants = () =>
  useBusinessQuery(["dashboard", "plants"], getDashboardPlants, {
    refetchInterval: DASHBOARD_REFRESH_MS,
  });
