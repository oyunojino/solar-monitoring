"use client";

import type { ReactNode } from "react";
import { ErrorState, Loading, StatCell, StatusBadge } from "@/components/ui";
import {
  ALARM_LEVEL_LABEL,
  ALARM_LEVEL_TONE,
  useUnreadAlarmCount,
} from "@/features/alarm";
import { formatClock, formatKw, formatKwh, formatPercent } from "@/lib/format";
import { useDashboardPlants } from "./queries";
import { summarizePlants } from "./rules";

const LEVELS = ["critical", "warning", "info"] as const;

function Cell({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 px-6 py-1 shadow-[-1px_0_0_var(--ln)] max-sm:px-4">
      {children}
    </div>
  );
}

function AlarmCounts() {
  const { data } = useUnreadAlarmCount();
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-mu">
        미확인 알람 {data ? `${data.total}건` : ""}
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2">
        {LEVELS.map((level) => (
          <div key={level}>
            <dt>
              <StatusBadge tone={ALARM_LEVEL_TONE[level]}>
                {ALARM_LEVEL_LABEL[level]}
              </StatusBadge>
            </dt>
            <dd className="mt-0.5 text-[22px] font-semibold">
              {data ? data[level] : "--"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** 전체 현황 요약 (DASH-001)과 미확인 알람 건수 (DASH-002) */
export function SummaryBand() {
  const { data, isPending, isError, refetch } = useDashboardPlants();

  let body: ReactNode;
  if (isPending) body = <Loading />;
  else if (isError) body = <ErrorState onRetry={() => refetch()} />;
  else {
    const s = summarizePlants(data.plants);
    const oldNote = s.oldCount > 0 ? ` · OLD ${s.oldCount}개소 제외` : "";
    body = (
      <div className="grid grid-cols-4 gap-y-6 max-sm:grid-cols-2">
        <Cell>
          <StatCell
            label="총 설비용량"
            value={formatKw(s.totalCapacityKw)}
            unit="kW"
            note={`발전소 ${s.plantCount}개소`}
          />
        </Cell>
        <Cell>
          <StatCell
            label="현재 출력"
            value={formatKw(s.currentOutputKw)}
            unit="kW"
            note={`설비용량 대비 ${formatPercent(s.outputRatioPercent)}%${oldNote}`}
          />
        </Cell>
        <Cell>
          <StatCell
            label="금일 발전량"
            value={formatKwh(s.todayEnergyKwh)}
            unit="kWh"
            note={`00:00~${formatClock(data.measuredAt)}${oldNote}`}
          />
        </Cell>
        <Cell>
          <AlarmCounts />
        </Cell>
      </div>
    );
  }

  return (
    <section
      aria-label="전체 현황"
      className="overflow-hidden rounded-[10px] bg-sf py-[18px]"
    >
      {body}
    </section>
  );
}
