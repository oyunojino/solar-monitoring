import type { CSSProperties } from "react";
import { cn } from "@/components/ui";
import { tileLabel, type ZoneView } from "./view";

/** 구역별 모듈 타일 (MLPE-002, 005). 저발전은 ▼와 테두리, 이름에 "출력 낮음" */
export function ZoneGrid({
  zones,
  bars,
  selectedId,
  onSelect,
}: {
  zones: readonly ZoneView[];
  bars: boolean;
  selectedId: string;
  onSelect: (moduleId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {zones.map(({ zone, cells }) => (
        <div key={zone.id} role="group" aria-label={zone.name}>
          <div className="mb-2 font-semibold">{zone.name}</div>
          <div className="overflow-x-auto">
            <div
              className="grid grid-cols-[repeat(var(--cols),minmax(64px,1fr))] gap-1.5"
              style={{ "--cols": zone.cols } as CSSProperties}
            >
              {cells.flatMap((row, r) =>
                row.map((t, c) =>
                  t ? (
                    <button
                      key={t.module.id}
                      type="button"
                      aria-label={tileLabel(t)}
                      aria-pressed={t.module.id === selectedId}
                      onClick={() => onSelect(t.module.id)}
                      className={cn(
                        "flex min-w-0 flex-col items-stretch gap-1 rounded-md border bg-sf2 p-1.5 text-tx",
                        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac",
                        t.low ? "border-wa" : "border-ln",
                        t.module.id === selectedId &&
                          "shadow-[inset_0_0_0_2px_var(--ac)]",
                      )}
                    >
                      <span
                        className="flex justify-between gap-1 text-[11px]"
                        aria-hidden="true"
                      >
                        <span
                          className={
                            t.module.id === selectedId ? "font-bold" : undefined
                          }
                        >
                          {t.module.id}
                        </span>
                        <span
                          className={
                            t.low ? "font-semibold text-wa" : "text-mu"
                          }
                        >
                          {t.low && "▼"}
                          {t.text}
                        </span>
                      </span>
                      {bars && (
                        <span
                          className="flex h-[34px] items-end bg-bg"
                          aria-hidden="true"
                        >
                          <span
                            className={cn("w-full", t.low ? "bg-wa" : "bg-bar")}
                            style={{ height: `${Math.round(t.bar * 100)}%` }}
                          />
                        </span>
                      )}
                    </button>
                  ) : (
                    <span
                      key={`${r}-${c}`}
                      aria-hidden="true"
                      className={cn(
                        "rounded-md border border-dashed border-ln/60",
                        bars ? "min-h-[68px]" : "min-h-[30px]",
                      )}
                    />
                  ),
                ),
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
