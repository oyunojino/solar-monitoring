import type { ReactNode } from "react";
import { cn } from "./cn";

/** neutral: 정지처럼 이상은 아니지만 동작하지 않는 상태 */
export type StatusTone =
  "ok" | "warning" | "critical" | "info" | "old" | "neutral";

const TONE: Record<
  StatusTone,
  { className: string; label: string; icon: ReactNode }
> = {
  ok: {
    className: "text-ok",
    label: "정상",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M5 8.2l2 2 4-4.2" />
      </>
    ),
  },
  warning: {
    className: "text-wa",
    label: "경고",
    icon: (
      <>
        <path d="M8 1.8L15 14H1z" />
        <path d="M8 6v3.5M8 11.8v.2" />
      </>
    ),
  },
  critical: {
    className: "text-cr",
    label: "긴급",
    icon: (
      <>
        <path d="M5 1.5h6L14.5 5v6L11 14.5H5L1.5 11V5z" />
        <path d="M8 4.8v4M8 11v.2" />
      </>
    ),
  },
  info: {
    className: "text-ac",
    label: "정보",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 7.2v4M8 4.8v.2" />
      </>
    ),
  },
  neutral: {
    className: "text-mu",
    label: "정지",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M6.3 5.5v5M9.7 5.5v5" />
      </>
    ),
  },
  old: {
    className: "text-old",
    label: "OLD",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.5" strokeDasharray="3 2.2" />
        <path d="M5 8h6" />
      </>
    ),
  },
};

export function StatusIcon({
  tone,
  size = 13,
}: {
  tone: StatusTone;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      {TONE[tone].icon}
    </svg>
  );
}

type StatusBadgeProps = {
  tone: StatusTone;
  /** 표시 글자. 없으면 상태 기본 이름(정상, 경고, 긴급, 정보, OLD) */
  children?: ReactNode;
  className?: string;
};

/** 상태를 색, 아이콘, 글자로 함께 보여 준다. */
export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12.5px] font-semibold whitespace-nowrap",
        TONE[tone].className,
        className,
      )}
    >
      <StatusIcon tone={tone} />
      {children ?? TONE[tone].label}
    </span>
  );
}
