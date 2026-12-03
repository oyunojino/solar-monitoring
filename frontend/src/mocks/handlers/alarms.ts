import { http, HttpResponse } from "msw";
import type { UnreadAlarmCount } from "@/api/types";
import { UNREAD_ALARMS, db } from "../data/db";
import { forbidden } from "./http";

const NONE: UnreadAlarmCount = { total: 0, critical: 0, warning: 0, info: 0 };

export const alarmHandlers = [
  http.get("*/api/alarms/unread-count", ({ request }) => {
    const businessId =
      new URL(request.url).searchParams.get("businessId") ?? "";
    if (!db.canAccessBusiness(db.currentUser(), businessId)) return forbidden();
    return HttpResponse.json<UnreadAlarmCount>(
      UNREAD_ALARMS[businessId] ?? NONE,
    );
  }),
];
