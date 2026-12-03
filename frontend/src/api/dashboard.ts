import { api } from "./client";
import type { DashboardPlantsResponse } from "./types";

export const getDashboardPlants = (businessId: string) =>
  api.get<DashboardPlantsResponse>(
    `/api/dashboard/plants?businessId=${encodeURIComponent(businessId)}`,
  );
