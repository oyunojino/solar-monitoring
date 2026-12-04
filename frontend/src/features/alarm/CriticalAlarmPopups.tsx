"use client";

import Link from "next/link";
import { Button, buttonClass, StatusIcon } from "@/components/ui";
import { alarmTarget, formatEventTime } from "@/features/history/labels";
import { useCriticalPopups } from "./popups";
import { ALARM_TYPE_LABEL } from "./rules";

/** 긴급 알람이 확인 화면으로 바로 가는 주소 */
export const alarmHistoryHref = (alarmId: string) =>
  `/history?ack=unacked&alarm=${encodeURIComponent(alarmId)}`;

/**
 * 긴급 알람 팝업 (ALM-004). 헤더 아래 오른쪽(좁은 화면은 아래쪽)에 쌓이며 화면 조작을 막지 않는다.
 * 나타나면 화면 낭독기가 바로 읽는다(role="alert"). 닫아도 확인 처리되지 않는다.
 */
export function CriticalAlarmPopups() {
  const popups = useCriticalPopups((s) => s.popups);
  const dismiss = useCriticalPopups((s) => s.dismiss);
  if (popups.length === 0) return null;
  return (
    <div
      aria-label="긴급 알람"
      role="region"
      className="fixed top-[68px] right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-3 max-lg:top-auto max-lg:bottom-4"
    >
      {popups.map((a) => (
        <div
          key={a.id}
          role="alert"
          className="rounded-[10px] border border-cr bg-sf p-4 text-sm shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
        >
          <p className="flex items-center gap-2 font-semibold text-cr">
            <StatusIcon tone="critical" />
            긴급 알람
          </p>
          <p className="mt-2 font-semibold text-tx">
            {a.plantName} · {ALARM_TYPE_LABEL[a.type]}
          </p>
          <p className="mt-1 text-mu">
            {alarmTarget(a)} · {formatEventTime(a.occurredAt, new Date())} 발생
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Link
              href={alarmHistoryHref(a.id)}
              onClick={() => dismiss(a.id)}
              className={buttonClass("primary")}
            >
              이력에서 보기
            </Link>
            <Button onClick={() => dismiss(a.id)}>닫기</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
