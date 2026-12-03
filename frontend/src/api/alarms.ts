import { api } from "./client";
import type { Alarm, UnreadAlarmCount } from "./types";

const q = encodeURIComponent;

export const getUnreadAlarmCount = (businessId: string) =>
  api.get<UnreadAlarmCount>(
    `/api/alarms/unread-count?businessId=${q(businessId)}`,
  );

/** 미확인 알람 최신순 */
export const getRecentAlarms = (businessId: string, limit = 10) =>
  api.get<Alarm[]>(
    `/api/alarms/recent?businessId=${q(businessId)}&limit=${limit}`,
  );
