"use client";

import { getRecentAlarms, getUnreadAlarmCount } from "@/api/alarms";
import { useBusinessQuery } from "@/features/business";

/** 실시간 알람(SSE, 7단계) 전까지는 1분마다 다시 조회한다. */
export const ALARM_REFRESH_MS = 60_000;

export const useUnreadAlarmCount = () =>
  useBusinessQuery(["alarms", "unread-count"], getUnreadAlarmCount, {
    refetchInterval: ALARM_REFRESH_MS,
  });

export const RECENT_ALARM_LIMIT = 10;

export const useRecentAlarms = () =>
  useBusinessQuery(
    ["alarms", "recent", RECENT_ALARM_LIMIT],
    (businessId) => getRecentAlarms(businessId, RECENT_ALARM_LIMIT),
    { refetchInterval: ALARM_REFRESH_MS },
  );
