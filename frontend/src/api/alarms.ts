import { api } from "./client";
import type { UnreadAlarmCount } from "./types";

export const getUnreadAlarmCount = (businessId: string) =>
  api.get<UnreadAlarmCount>(
    `/api/alarms/unread-count?businessId=${encodeURIComponent(businessId)}`,
  );
