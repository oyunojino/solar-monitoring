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
  /**
   * 행 선택. 행을 누르거나 첫 칸의 버튼(키보드)으로 고른다.
   * 고른 행은 배경과 왼쪽 막대, 버튼의 aria-pressed로 알린다.
   */
  selection?: {
    selectedKey: string | null;
    onSelect: (row: T) => void;
    /** 선택 버튼의 이름(예: "12.03 10:31:04 바람골발전소 계통 이상") */
    label: (row: T) => string;
  };
};

const HEIGHT = { short: "h-[260px]", normal: "h-[360px]", tall: "h-[520px]" };

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  height,
  empty = "데이터가 없습니다.",
  selection,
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
            rows.map((row) => {
              const key = rowKey(row);
              const selected = selection?.selectedKey === key;
              return (
                <tr
                  key={key}
                  onClick={
                    selection ? () => selection.onSelect(row) : undefined
                  }
                  className={cn(
                    selection && "cursor-pointer hover:bg-sf2",
                    selected && "bg-sf2 shadow-[inset_3px_0_0_var(--ac)]",
                  )}
                >
                  {columns.map((c, i) => (
                    <td
                      key={c.key}
                      className={cn(
                        "border-b border-ln px-2.5 py-3 whitespace-nowrap",
                        align(c),
                      )}
                    >
                      {selection && i === 0 ? (
                        <button
                          type="button"
                          aria-pressed={selected}
                          aria-label={selection.label(row)}
                          onClick={(e) => {
                            e.stopPropagation();
                            selection.onSelect(row);
                          }}
                          className={cn(
                            "rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac",
                            selected && "font-semibold",
                          )}
                        >
                          {c.cell(row)}
                        </button>
                      ) : (
                        c.cell(row)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
