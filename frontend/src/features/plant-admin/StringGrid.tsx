"use client";

import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  useRef,
} from "react";
import { cn } from "@/components/ui";
import { arrowOf, type Cell, cellKey, hasCell } from "@/domain/mlpe/edit";

/** 스트링 색(목업 순서). 색은 보조이고, 칸마다 "S1" 글자와 순서 숫자를 함께 쓴다. */
const STRING_STYLES = [
  "border-wa bg-wa/25",
  "border-ok bg-ok/25",
  "border-bar bg-bar/25",
  "border-s4 bg-s4/25",
] as const;
export const STRING_SWATCH = ["bg-wa", "bg-ok", "bg-bar", "bg-s4"] as const;
export const stringStyle = (no: number) =>
  STRING_STYLES[(no - 1) % STRING_STYLES.length];
export const stringSwatch = (no: number) =>
  STRING_SWATCH[(no - 1) % STRING_SWATCH.length];

export type GridString = { no: number; cells: readonly Cell[] };
export type EditMethod = "drag" | "one";

type StringGridProps = {
  label: string;
  rows: number;
  cols: number;
  /** 이 구역의 스트링(편집 중인 것 포함) */
  strings: readonly GridString[];
  /** 저장된 모듈 이름: "0-0" → "M01" */
  moduleIds: ReadonlyMap<string, string>;
  /** 편집 중인 스트링 번호. 없으면 0(칸을 누를 수 없다) */
  editingNo: number;
  method: EditMethod;
  onAdd: (c: Cell) => void;
  /** 드래그로 지나간 칸 */
  onVisit: (c: Cell) => void;
  onRemove: (c: Cell) => void;
};

/**
 * 구역 격자 (EDIT-002). 편집 중인 스트링에 칸을 잇는다.
 * - 드래그: 누른 채 연결 순서대로 끈다(마우스, 터치).
 * - 하나씩: 빈 칸을 누르면 마지막 순서로. 키보드는 어느 방식이든 Enter·Space로 추가.
 * - 연결된 칸을 두 번 누르거나 Delete·Backspace를 누르면 뺀다.
 */
export function StringGrid({
  label,
  rows,
  cols,
  strings,
  moduleIds,
  editingNo,
  method,
  onAdd,
  onVisit,
  onRemove,
}: StringGridProps) {
  const dragging = useRef(false);
  // 방금 추가한 칸은 두 번 누르기의 두 번째 누름으로 바로 지우지 않는다.
  const added = useRef<{ key: string; t: number } | null>(null);
  const editing = strings.find((s) => s.no === editingNo);
  const path = editing?.cells ?? [];
  const last = path[path.length - 1];

  const ownerOf = (c: Cell) => strings.find((s) => hasCell(s.cells, c));
  const editable = (c: Cell) =>
    editingNo > 0 && (ownerOf(c)?.no ?? editingNo) === editingNo;
  const mark = (c: Cell) =>
    (added.current = { key: cellKey(c), t: Date.now() });

  const cellAt = (x: number, y: number): Cell | null => {
    const el = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-cell]");
    if (!el) return null;
    const [row, col] = el.dataset.cell!.split("-").map(Number);
    return { row, col };
  };

  const down = (e: PointerEvent, c: Cell) => {
    if (method !== "drag" || !editable(c) || e.button > 0) return;
    e.preventDefault();
    // 터치는 누른 칸이 포인터를 잡으므로 놓아 주어야 다른 칸 위치를 찾을 수 있다.
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    if (hasCell(path, c)) {
      dragging.current = last !== undefined && cellKey(last) === cellKey(c);
      return;
    }
    dragging.current = true;
    mark(c);
    onVisit(c);
  };
  const move = (e: PointerEvent) => {
    if (!dragging.current) return;
    if (e.buttons === 0) {
      dragging.current = false;
      return;
    }
    const c = cellAt(e.clientX, e.clientY);
    if (c && (!last || cellKey(last) !== cellKey(c)) && editable(c)) onVisit(c);
  };
  const stop = () => {
    dragging.current = false;
  };

  const click = (e: MouseEvent, c: Cell) => {
    if (!editable(c) || hasCell(path, c)) return;
    // 드래그 방식에서 마우스 누름은 pointerdown이 처리한다. 키보드(detail 0)만 여기서.
    if (method === "drag" && e.detail > 0) return;
    if (e.detail > 1) return;
    mark(c);
    onAdd(c);
  };
  const remove = (c: Cell) => {
    if (!editable(c) || !hasCell(path, c)) return;
    const a = added.current;
    if (a && a.key === cellKey(c) && Date.now() - a.t < 600) return;
    onRemove(c);
  };

  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const c = { row, col };
      const s = ownerOf(c);
      const i = s ? s.cells.findIndex((x) => cellKey(x) === cellKey(c)) : -1;
      const next = s?.cells[i + 1];
      const id = moduleIds.get(cellKey(c));
      const can = editable(c);
      const other = editingNo > 0 && s && s.no !== editingNo;
      cells.push(
        <button
          key={cellKey(c)}
          type="button"
          data-cell={cellKey(c)}
          disabled={!can}
          aria-label={`${row + 1}행 ${col + 1}열, ${s ? `스트링 ${s.no}, 순서 ${i + 1}` : "미연결"}${id && s ? `, ${id}` : ""}`}
          onPointerDown={(e) => down(e, c)}
          onClick={(e) => click(e, c)}
          onDoubleClick={() => remove(c)}
          onKeyDown={(e) => {
            if (e.key === "Delete" || e.key === "Backspace") {
              e.preventDefault();
              added.current = null;
              remove(c);
            }
          }}
          className={cn(
            "flex h-16 min-w-0 flex-col items-center justify-between rounded-md border-2 p-1 text-tx select-none",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac disabled:cursor-default",
            s ? stringStyle(s.no) : "border-dashed border-mu/60 bg-sf",
            other && "opacity-35",
            can && (method === "drag" ? "cursor-crosshair" : "cursor-pointer"),
          )}
        >
          <span
            className="flex w-full justify-between text-[10px] leading-none"
            aria-hidden="true"
          >
            <b>{s ? `S${s.no}` : ""}</b>
            <span>{s ? (next ? arrowOf(c, next) : "끝") : ""}</span>
          </span>
          <span className="text-lg leading-none font-bold" aria-hidden="true">
            {s ? i + 1 : editingNo ? "+" : "-"}
          </span>
          <span className="text-[10px] leading-none text-mu" aria-hidden="true">
            {s ? (id ?? "") : ""}
          </span>
        </button>,
      );
    }
  }

  return (
    <div className="overflow-x-auto pb-1">
      <div
        role="group"
        aria-label={label}
        className={cn(
          "mx-auto grid w-max grid-cols-[repeat(var(--cols),64px)] gap-1.5",
          editingNo && method === "drag" ? "touch-none" : "touch-manipulation",
        )}
        style={{ "--cols": cols } as CSSProperties}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={stop}
      >
        {cells}
      </div>
    </div>
  );
}
