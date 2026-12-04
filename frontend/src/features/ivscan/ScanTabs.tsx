"use client";

import type { ReactNode } from "react";
import type { InverterControlStatus, InverterStrings } from "@/api/types";
import { EmptyState, ErrorState, Loading } from "@/components/ui";
import { formatNumber, OLD_TEXT } from "@/lib/format";
import { IvPoints, StringTable } from "./IvPoints";
import { useInverterStrings } from "./queries";

const pad = (n: number) => String(n).padStart(2, "0");
/** "12.03 12:00" */
export const formatScanTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function WithStrings({
  inverterId,
  children,
}: {
  inverterId: string;
  children: (data: InverterStrings) => ReactNode;
}) {
  const q = useInverterStrings(inverterId);
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  return <>{children(q.data)}</>;
}

/** IV SCAN POINTS 탭: 마지막 스캔 시각과 곡선. OLD면 데이터 없음 */
export function PointsTab({ inverter }: { inverter: InverterControlStatus }) {
  if (inverter.commStatus !== "normal")
    return <EmptyState>{OLD_TEXT} 스캔 데이터가 없습니다.</EmptyState>;
  return (
    <WithStrings inverterId={inverter.id}>
      {(data) =>
        data.scan ? (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-mu">
              마지막 스캔{" "}
              <b className="text-tx">{formatScanTime(data.scan.at)}</b> · 일사량{" "}
              {formatNumber(data.scan.irradianceWm2, 0)} W/m²
            </p>
            <IvPoints key={data.scan.id} data={data} />
          </div>
        ) : (
          <EmptyState>{OLD_TEXT} 스캔 데이터가 없습니다.</EmptyState>
        )
      }
    </WithStrings>
  );
}

/** 스트링 정보 탭 (IVS-007) */
export function StringsTab({ inverter }: { inverter: InverterControlStatus }) {
  return (
    <WithStrings inverterId={inverter.id}>
      {(data) => <StringTable data={data} />}
    </WithStrings>
  );
}
