import type { ReactNode } from "react";
import { cn } from "./cn";

type StatCellProps = {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  note?: ReactNode;
  /** md: 주요 지표(30px), sm: 보조 지표(20px) */
  size?: "md" | "sm";
};

/** 요약 칸: 이름, 큰 숫자와 단위, 보조 설명 */
export function StatCell({
  label,
  value,
  unit,
  note,
  size = "md",
}: StatCellProps) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-mu">{label}</div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-[5px]">
        <span
          className={cn(
            "leading-tight font-semibold whitespace-nowrap",
            size === "md" ? "text-[30px] max-sm:text-[24px]" : "text-xl",
          )}
        >
          {value}
        </span>
        {unit && <span className="text-mu">{unit}</span>}
      </div>
      {note && <div className="mt-1 text-xs text-mu">{note}</div>}
    </div>
  );
}

const GRID_COLUMNS = {
  3: "grid-cols-3 max-sm:grid-cols-1",
  4: "grid-cols-4 max-sm:grid-cols-2",
  5: "grid-cols-5 max-lg:grid-cols-3 max-sm:grid-cols-2",
  6: "grid-cols-6 max-lg:grid-cols-3 max-sm:grid-cols-2",
} as const;

/** 요약 칸 격자. 3열(680px 이하 1열), 4·5·6열(5·6열은 900px 이하 3열), 680px 이하 2열, 칸 사이 세로선 */
export function StatGrid({
  children,
  className,
  columns = 4,
}: {
  children: ReactNode;
  className?: string;
  columns?: keyof typeof GRID_COLUMNS;
}) {
  return (
    <div
      className={cn(
        "grid gap-y-6 overflow-hidden",
        GRID_COLUMNS[columns],
        className,
      )}
    >
      {children}
    </div>
  );
}

export function StatGridCell({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 px-6 py-1 shadow-[-1px_0_0_var(--ln)] max-sm:px-4">
      {children}
    </div>
  );
}
