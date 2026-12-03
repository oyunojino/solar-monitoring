"use client";

import Link from "next/link";
import { getUnreadAlarmCount } from "@/api/alarms";
import { buttonClass, cn } from "@/components/ui";
import { useBusinessQuery } from "@/features/business";

function BellIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M4 11V7a4 4 0 018 0v4l1.5 1.5h-11zM6.5 14h3" />
    </svg>
  );
}

/** 헤더 알림 버튼. 미확인 알람 건수를 보여 주고 알람/제어 이력으로 이동한다. */
export function NotificationLink() {
  const { data } = useBusinessQuery(
    ["alarms", "unread-count"],
    getUnreadAlarmCount,
  );
  const total = data?.total;

  return (
    <Link
      href="/history"
      aria-label={total === undefined ? "알림" : `알림, 미확인 ${total}건`}
      className={buttonClass()}
    >
      <BellIcon />
      {total !== undefined && (
        <span className={cn("font-bold", total > 0 ? "text-cr" : "text-mu")}>
          미확인 {total}
        </span>
      )}
    </Link>
  );
}
