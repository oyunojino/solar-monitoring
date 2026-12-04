import { api } from "./client";
import { toQuery } from "./query";
import type { Alarm, AlarmListQuery, Page, UnreadAlarmCount } from "./types";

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

/** 알람 이력 (HIS-001) */
export const getAlarms = (query: AlarmListQuery) =>
  api.get<Page<Alarm>>(`/api/alarms?${toQuery(query)}`);

/** 알람 확인·조치 (ALM-002) */
export const acknowledgeAlarm = (alarmId: string, memo: string) =>
  api.post<Alarm>(`/api/alarms/${q(alarmId)}/ack`, { memo });
