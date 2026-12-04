"use client";

import type { InverterControlStatus } from "@/api/types";
import { cn, Panel, StatusBadge } from "@/components/ui";
import { formatKw } from "@/lib/format";
import { COMM_BADGE, commSummary } from "./labels";

type Props = {
  inverters: readonly InverterControlStatus[];
  selectedId: string;
  onSelect: (inverterId: string) => void;
};

/** 인버터 실시간 통신상태 (CTL-004). 눌러서 제어할 인버터를 고른다. */
export function InverterCommList({ inverters, selectedId, onSelect }: Props) {
  return (
    <Panel
      title="인버터 통신상태"
      actions={
        <span className="text-xs text-mu">{commSummary(inverters)}</span>
      }
    >
      <ul
        aria-label="인버터 목록"
        className="grid grid-cols-1 content-start max-lg:grid-cols-2 max-lg:gap-x-4 max-sm:h-[450px] max-sm:grid-cols-1 max-sm:overflow-auto"
      >
        {inverters.map((inv) => {
          const selected = inv.id === selectedId;
          const badge = COMM_BADGE[inv.commStatus];
          return (
            <li key={inv.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(inv.id)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 border-b border-ln px-2 text-left",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ac",
                  selected
                    ? "rounded-md bg-sf2 font-bold shadow-[inset_0_0_0_2px_var(--ac)]"
                    : "hover:bg-sf2",
                )}
              >
                <b>{inv.name}</b>
                <span className="ml-auto whitespace-nowrap">
                  {formatKw(inv.activeKw, { old: inv.commStatus !== "normal" })}{" "}
                  kW
                </span>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
