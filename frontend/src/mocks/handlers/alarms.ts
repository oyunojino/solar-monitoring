import { http } from "msw";
import { db } from "../data/db";
import { forbidden, withAuth } from "./http";

const businessIdOf = (request: Request) =>
  new URL(request.url).searchParams.get("businessId") ?? "";

export const alarmHandlers = [
  http.get(
    "*/api/alarms/unread-count",
    withAuth(({ request }, me) => {
      const count = db.unreadAlarmCount(me, businessIdOf(request));
      return count ? Response.json(count) : forbidden();
    }),
  ),

  /** 미확인 알람 최신순 */
  http.get(
    "*/api/alarms/recent",
    withAuth(({ request }, me) => {
      const alarms = db.alarmsFor(me, businessIdOf(request));
      if (!alarms) return forbidden();
      const limit = Number(
        new URL(request.url).searchParams.get("limit") ?? 10,
      );
      return Response.json(
        alarms
          .filter((a) => !a.acknowledged)
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
          .slice(0, limit),
      );
    }),
  ),
];
