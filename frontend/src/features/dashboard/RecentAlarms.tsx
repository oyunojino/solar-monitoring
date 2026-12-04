"use client";

import Link from "next/link";
import type { Alarm } from "@/api/types";
import {
  EmptyState,
  ErrorState,
  Loading,
  Panel,
  StatusBadge,
} from "@/components/ui";
import {
  ALARM_LEVEL_LABEL,
  ALARM_LEVEL_TONE,
  useRecentAlarms,
  useUnreadAlarmCount,
} from "@/features/alarm";
import { formatClock } from "@/lib/format";

/** 오늘이면 시각만, 아니면 날짜를 앞에 붙인다. */
function alarmTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = formatClock(d, { seconds: true });
  if (d.toDateString() === now.toDateString()) return time;
  const md = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${md} ${time}`;
}

function AlarmItem({ alarm }: { alarm: Alarm }) {
  return (
    <li className="border-b border-ln py-3.5">
      <div className="flex justify-between gap-2">
        <StatusBadge tone={ALARM_LEVEL_TONE[alarm.level]}>
          {ALARM_LEVEL_LABEL[alarm.level]}
        </StatusBadge>
        <time dateTime={alarm.occurredAt} className="text-xs text-mu">
          {alarmTime(alarm.occurredAt)}
        </time>
      </div>
      <div className="mt-2 font-semibold">{alarm.plantName}</div>
      <div className="text-xs text-mu">{alarm.message}</div>
    </li>
  );
}

/** 최근 알람 (DASH-002): 미확인 알람 최신순 */
export function RecentAlarms() {
  const { data: alarms, isPending, isError, refetch } = useRecentAlarms();
  const { data: count } = useUnreadAlarmCount();

  return (
    <Panel
      title="최근 알람"
      actions={
        <>
          {count && (
            <span className="text-xs text-mu">미확인 {count.total}건</span>
          )}
          <Link
            href="/history?ack=unacked"
            className="text-xs underline underline-offset-2"
          >
            전체 보기
          </Link>
        </>
      }
    >
      {isPending ? (
        <Loading />
      ) : isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : alarms.length === 0 ? (
        <EmptyState>미확인 알람이 없습니다.</EmptyState>
      ) : (
        <ul
          aria-label="미확인 알람 목록"
          tabIndex={0}
          className="overflow-auto focus-visible:outline-2 focus-visible:outline-ac max-sm:max-h-[470px] sm:h-[470px]"
        >
          {alarms.map((a) => (
            <AlarmItem key={a.id} alarm={a} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
