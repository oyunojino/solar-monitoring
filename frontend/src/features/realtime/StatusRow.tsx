import type { PlantRealtime } from "@/api/types";
import { StatusBadge } from "@/components/ui";
import { commBadge, gridBadge, operationBadge } from "./labels";

/** 계통·통신·운영 상태 (MON-006, 007, 008) */
export function StatusRow({ realtime }: { realtime: PlantRealtime }) {
  const items = [
    { name: "계통", ...gridBadge(realtime) },
    { name: "통신", ...commBadge(realtime) },
    { name: "운영", ...operationBadge(realtime) },
  ];
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t border-ln pt-4">
      {items.map((item) => (
        <div key={item.name} className="flex items-center gap-2.5">
          <dt className="text-mu">{item.name}</dt>
          <dd className="flex items-center gap-2.5">
            <StatusBadge tone={item.tone}>{item.label}</StatusBadge>
            <span className="text-xs text-mu">{item.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
