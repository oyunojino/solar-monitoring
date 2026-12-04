"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useBusinessId } from "@/features/business";
import { CriticalAlarmPopups } from "./CriticalAlarmPopups";
import { invalidateAlarms } from "./invalidate";
import { useCriticalPopups } from "./popups";
import { runAlarmStream } from "./stream";

/**
 * 실시간 알람 (ALM-004). 로그인 화면 밖에서 한 번만 연결한다.
 * 새 알람이 오면 알람 관련 조회를 다시 받고, 긴급이면 팝업을 띄운다.
 * 사업자를 바꾸면 다시 연결한다.
 */
export function AlarmLive() {
  const businessId = useBusinessId();
  const client = useQueryClient();
  const push = useCriticalPopups((s) => s.push);
  const clear = useCriticalPopups((s) => s.clear);

  useEffect(() => {
    if (!businessId) return;
    const controller = new AbortController();
    let opened = false;
    void runAlarmStream({
      businessId,
      signal: controller.signal,
      onOpen: () => {
        // 다시 연결되면 끊긴 사이의 변화(확인, 해제)도 반영한다.
        if (opened) void invalidateAlarms(client);
        opened = true;
      },
      onAlarm: (alarm) => {
        void invalidateAlarms(client);
        if (alarm.level === "critical" && !alarm.acknowledged) push(alarm);
      },
    });
    return () => {
      controller.abort();
      clear();
    };
  }, [businessId, client, push, clear]);

  return <CriticalAlarmPopups />;
}
