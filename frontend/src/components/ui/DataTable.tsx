import type { ReactNode } from "react";
import { cn } from "./cn";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** 숫자는 오른쪽, 글자는 왼쪽. 기본은 숫자(오른쪽). */
  align?: "left" | "right";
};

type DataTableProps<T> = {
  caption: string;
  columns: ReadonlyArray<Column<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T) => string;
  /** 고정 높이 스크롤 영역. 헤더는 위에 고정된다. */
  height?: "short" | "normal" | "tall";
  empty?: ReactNode;
};

const HEIGHT = { short: "h-[260px]", normal: "h-[360px]", tall: "h-[520px]" };

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  height,
  empty = "데이터가 없습니다.",
}: DataTableProps<T>) {
  const align = (c: Column<T>) =>
    c.align === "left" ? "text-left" : "text-right";
  return (
    <div className={cn("overflow-auto", height && HEIGHT[height])}>
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "sticky top-0 bg-sf px-2.5 py-3 text-xs font-medium whitespace-nowrap text-mu shadow-[inset_0_-1px_0_var(--ln)]",
                  align(c),
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-2.5 py-8 text-center text-mu"
              >
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "border-b border-ln px-2.5 py-3 whitespace-nowrap",
                      align(c),
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
