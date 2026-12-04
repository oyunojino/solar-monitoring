"use client";

import { getRecentAlarms, getUnreadAlarmCount } from "@/api/alarms";
import { useBusinessQuery } from "@/features/business";

// 실시간 알람 스트림(AlarmLive)이 새 알람을 받으면 다시 조회하므로 주기 조회는 하지 않는다.

export const useUnreadAlarmCount = () =>
  useBusinessQuery(["alarms", "unread-count"], getUnreadAlarmCount);

export const RECENT_ALARM_LIMIT = 10;

export const useRecentAlarms = () =>
  useBusinessQuery(["alarms", "recent", RECENT_ALARM_LIMIT], (businessId) =>
    getRecentAlarms(businessId, RECENT_ALARM_LIMIT),
  );
