import { http } from "msw";
import type { DashboardPlantsResponse } from "@/api/types";
import { db } from "../data/db";
import { forbidden, withAuth } from "./http";

export const dashboardHandlers = [
  http.get(
    "*/api/dashboard/plants",
    withAuth(({ request }, me) => {
      const now = new Date();
      const businessId =
        new URL(request.url).searchParams.get("businessId") ?? "";
      const plants = db.plantSnapshots(me, businessId, now);
      if (!plants) return forbidden();
      return Response.json({
        measuredAt: now.toISOString(),
        plants,
      } satisfies DashboardPlantsResponse);
    }),
  ),
];
