"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import type { EquipmentDevice, EquipmentPoint } from "@/api/types";
import { RefreshBar } from "@/components/layout";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  Loading,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui";
import { formatPointValue, type PointFilter } from "@/domain/equipment/points";
import { useSelectedPlant } from "@/features/realtime/useSelectedPlant";
import {
  formatClock,
  formatKw,
  formatNumber,
  formatReceivedAt,
} from "@/lib/format";
import { parsePointFilter, toPointSearch } from "./conditions";
import { POINTS_REFRESH_MS, usePlantPoints } from "./queries";

const STATUS_OPTIONS = [
  { value: "", label: "전체 상태" },
  { value: "normal", label: "정상" },
  { value: "old", label: "OLD" },
] as const;

/** 설비·상태·포인트명 조건. [조회]를 눌러야 반영된다. 발전소는 고르면 바로 바뀐다. */
function PointFilters({
  applied,
  devices,
  onSubmit,
}: {
  applied: PointFilter;
  devices: readonly EquipmentDevice[];
  onSubmit: (f: PointFilter) => void;
}) {
  const [draft, setDraft] = useState(applied);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(draft);
  };
  return (
    <form aria-label="포인트 조회 조건" onSubmit={submit} className="contents">
      <Select
        aria-label="설비"
        value={draft.deviceId}
        onChange={(e) => setDraft({ ...draft, deviceId: e.target.value })}
      >
        <option value="">전체 설비</option>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="상태"
        value={draft.status}
        onChange={(e) =>
          setDraft({
            ...draft,
            status: e.target.value as PointFilter["status"],
          })
        }
      >
        {STATUS_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      <Input
        type="search"
        aria-label="포인트명 검색"
        placeholder="포인트명 (예: 전압)"
        maxLength={30}
        value={draft.q}
        onChange={(e) => setDraft({ ...draft, q: e.target.value })}
        className="w-44 max-sm:w-full"
      />
      <Button type="submit" variant="primary">
        조회
      </Button>
    </form>
  );
}

/** 설비별 포인트 모니터링 (PNT-001). 관리자·운영자만 */
export function PointsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { list, selected: plant, select } = useSelectedPlant();
  const filter = parsePointFilter(search);
  const points = usePlantPoints(plant?.id, filter);
  const [now] = useState(() => new Date());

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!plant) {
    return (
      <Panel>
        <EmptyState>볼 수 있는 발전소가 없습니다.</EmptyState>
      </Panel>
    );
  }

  const apply = (f: PointFilter) => {
    const next = toPointSearch(plant.id, f);
    if (next === toPointSearch(plant.id, filter)) void points.refetch();
    else router.push(`${pathname}?${next}`, { scroll: false });
  };
  const data = points.data?.plant.id === plant.id ? points.data : undefined;

  return (
    <div className="flex flex-col gap-4">
      <RefreshBar
        dataUpdatedAt={points.dataUpdatedAt}
        intervalMs={POINTS_REFRESH_MS}
      />
      <section
        aria-label="발전소와 조회 조건"
        className="flex flex-wrap items-center gap-3 rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
      >
        <Select
          aria-label="발전소 선택"
          value={plant.id}
          onChange={(e) => select(e.target.value)}
          className="font-bold"
        >
          {list.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {formatKw(p.capacityKw)} kW
            </option>
          ))}
        </Select>
        <PointFilters
          key={`${plant.id}?${toPointSearch(plant.id, filter)}`}
          applied={filter}
          devices={data?.devices ?? []}
          onSubmit={apply}
        />
        <span className="ml-auto text-mu max-sm:ml-0">
          마지막 업데이트{" "}
          <b className="text-tx">
            {data?.updatedAt
              ? formatClock(data.updatedAt, { seconds: true })
              : "--"}
          </b>
        </span>
      </section>
      <Panel
        title="설비별 포인트"
        actions={
          data && (
            <span className="text-xs text-mu">
              {formatNumber(data.points.length, 0)}개 포인트
            </span>
          )
        }
      >
        {points.isPending ? (
          <Loading />
        ) : points.isError ? (
          <ErrorState onRetry={() => points.refetch()} />
        ) : (
          <DataTable<EquipmentPoint>
            caption="설비별 포인트"
            columns={[
              {
                key: "device",
                header: "설비",
                align: "left",
                cell: (p) => <b>{p.deviceName}</b>,
              },
              {
                key: "name",
                header: "포인트명",
                align: "left",
                cell: (p) => p.name,
              },
              {
                key: "value",
                header: "현재값",
                cell: (p) => formatPointValue(p.key, p.value),
              },
              {
                key: "unit",
                header: "단위",
                align: "left",
                cell: (p) => <span className="text-mu">{p.unit}</span>,
              },
              {
                key: "at",
                header: "수신 시각",
                cell: (p) => formatReceivedAt(p.receivedAt, now),
              },
              {
                key: "status",
                header: "상태",
                align: "left",
                cell: (p) =>
                  p.status === "normal" ? (
                    <StatusBadge tone="ok">정상</StatusBadge>
                  ) : (
                    <StatusBadge tone="old">OLD</StatusBadge>
                  ),
              },
            ]}
            rows={data?.points ?? []}
            rowKey={(p) => `${p.deviceId}-${p.key}`}
            height="tall"
            empty="조건에 맞는 포인트가 없습니다."
          />
        )}
      </Panel>
    </div>
  );
}
