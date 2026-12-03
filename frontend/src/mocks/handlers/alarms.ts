import { http } from "msw";
import type { UnreadAlarmCount } from "@/api/types";
import { UNREAD_ALARMS, db } from "../data/db";
import { forbidden, withAuth } from "./http";

const NONE: UnreadAlarmCount = { total: 0, critical: 0, warning: 0, info: 0 };

export const alarmHandlers = [
  http.get(
    "*/api/alarms/unread-count",
    withAuth(({ request }, me) => {
      const businessId =
        new URL(request.url).searchParams.get("businessId") ?? "";
      if (!db.canAccessBusiness(me, businessId)) return forbidden();
      return Response.json(UNREAD_ALARMS[businessId] ?? NONE);
    }),
  ),
];
