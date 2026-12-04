"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import type { Rtu, RtuLog } from "@/api/types";
import { RefreshBar } from "@/components/layout";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  Loading,
  Pagination,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  clampLogRange,
  formatResponseMs,
  oldestLogDay,
  RTU_LOG_RETENTION_DAYS,
} from "@/domain/equipment/rtu";
import { periodKey } from "@/domain/monitoring/period";
import { formatNumber, formatReceivedAt } from "@/lib/format";
import {
  parseRtuParams,
  resolveRtu,
  type RtuParams,
  toRtuSearch,
} from "./conditions";
import { RTU_REFRESH_MS, useRtuLogs, useRtus } from "./queries";

const commBadge = (r: Rtu) =>
  r.commStatus === "normal" ? (
    <StatusBadge tone="ok">정상</StatusBadge>
  ) : (
    <StatusBadge tone="old">OLD</StatusBadge>
  );

/** RTU 목록 (RTU-001). 행을 고르면 아래에 통신 로그 */
function RtuList({
  rtus,
  selectedId,
  now,
  onSelect,
}: {
  rtus: readonly Rtu[];
  selectedId: string;
  now: Date;
  onSelect: (r: Rtu) => void;
}) {
  return (
    <Panel
      title="RTU 목록"
      actions={<span className="text-xs text-mu">{rtus.length}대</span>}
    >
      <DataTable<Rtu>
        caption="RTU 목록"
        columns={[
          {
            key: "name",
            header: "RTU ID",
            align: "left",
            cell: (r) => <b>{r.name}</b>,
          },
          {
            key: "plant",
            header: "발전소",
            align: "left",
            cell: (r) => r.plantName,
          },
          { key: "comm", header: "통신상태", align: "left", cell: commBadge },
          {
            key: "last",
            header: "마지막 수신",
            cell: (r) => formatReceivedAt(r.lastReceivedAt, now),
          },
          {
            key: "devices",
            header: "설비 수",
            cell: (r) => formatNumber(r.deviceCount, 0),
          },
        ]}
        rows={rtus}
        rowKey={(r) => r.id}
        height="short"
        empty="볼 수 있는 RTU가 없습니다."
        selection={{
          selectedKey: selectedId,
          onSelect,
          label: (r) =>
            `${r.name} ${r.plantName} ${r.commStatus === "normal" ? "정상" : "OLD"}`,
        }}
      />
    </Panel>
  );
}

/** 로그 조회 조건 (RTU-002). [조회]를 눌러야 반영되고 1페이지부터 */
function LogFilters({
  applied,
  now,
  onSubmit,
}: {
  applied: RtuParams;
  now: Date;
  onSubmit: (p: RtuParams) => void;
}) {
  const [draft, setDraft] = useState(applied);
  const today = periodKey("day", now);
  const oldest = oldestLogDay(now);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...draft,
      ...clampLogRange(draft.from, draft.to, now),
      page: 1,
    });
  };
  return (
    <form
      aria-label="로그 조회 조건"
      onSubmit={submit}
      className="mb-3 flex flex-wrap items-center gap-2"
    >
      <span className="flex items-center gap-2">
        <Input
          type="date"
          aria-label="시작일"
          value={draft.from}
          min={oldest}
          max={draft.to || today}
          required
          onChange={(e) => setDraft({ ...draft, from: e.target.value })}
        />
        <span aria-hidden="true">~</span>
        <Input
          type="date"
          aria-label="종료일"
          value={draft.to}
          min={draft.from || oldest}
          max={today}
          required
          onChange={(e) => setDraft({ ...draft, to: e.target.value })}
        />
      </span>
      <Select
        aria-label="결과"
        value={draft.result}
        onChange={(e) =>
          setDraft({ ...draft, result: e.target.value as RtuParams["result"] })
        }
      >
        <option value="">전체</option>
        <option value="success">성공</option>
        <option value="failure">실패</option>
        <option value="duplicate">중복</option>
      </Select>
      <Button type="submit" variant="primary">
        조회
      </Button>
      <Button
        type="button"
        disabled
        className="ml-auto max-sm:ml-0"
        title="2차 범위(RTU-003)"
      >
        엑셀·PDF (추후 적용)
      </Button>
    </form>
  );
}

/** RTU 통신 이력 (RTU-001, RTU-002). 관리자·운영자만 */
export function RtuPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [now] = useState(() => new Date());
  const params = parseRtuParams(search, now);
  const rtus = useRtus();
  const rtu = rtus.data ? resolveRtu(rtus.data, params.rtuId) : undefined;
  const logs = useRtuLogs(rtu?.id, params);

  const go = (p: RtuParams, mode: "push" | "replace" = "push") =>
    router[mode](`${pathname}?${toRtuSearch(p)}`, { scroll: false });

  // 주소의 RTU가 목록에 없으면 실제로 보여 주는 RTU로 맞춘다.
  const fix =
    rtu && rtu.id !== params.rtuId
      ? toRtuSearch({ ...params, rtuId: rtu.id, page: 1 })
      : null;
  useEffect(() => {
    if (fix) router.replace(`${pathname}?${fix}`, { scroll: false });
  }, [fix, router, pathname]);

  if (rtus.isPending) return <Loading />;
  if (rtus.isError) return <ErrorState onRetry={() => rtus.refetch()} />;
  if (!rtu) {
    return (
      <Panel>
        <EmptyState>볼 수 있는 RTU가 없습니다.</EmptyState>
      </Panel>
    );
  }

  const applied = { ...params, rtuId: rtu.id };
  const submit = (p: RtuParams) =>
    toRtuSearch(p) === toRtuSearch(applied) ? void logs.refetch() : go(p);
  const data = logs.data;

  return (
    <div className="flex flex-col gap-4">
      <RefreshBar
        dataUpdatedAt={rtus.dataUpdatedAt}
        intervalMs={RTU_REFRESH_MS}
      />
      <RtuList
        rtus={rtus.data}
        selectedId={rtu.id}
        now={now}
        onSelect={(r) => go({ ...applied, rtuId: r.id, page: 1 }, "replace")}
      />
      <Panel
        title={`${rtu.name} 통신 로그`}
        actions={
          <span className="text-xs text-mu">
            {rtu.plantName} · 보관 기간 {RTU_LOG_RETENTION_DAYS}일
          </span>
        }
      >
        <LogFilters
          key={toRtuSearch(applied)}
          applied={applied}
          now={now}
          onSubmit={submit}
        />
        {logs.isPending ? (
          <Loading />
        ) : logs.isError ? (
          <ErrorState onRetry={() => logs.refetch()} />
        ) : (
          <>
            <DataTable<RtuLog>
              caption={`${rtu.name} 통신 로그`}
              columns={[
                {
                  key: "at",
                  header: "시각",
                  align: "left",
                  cell: (l) => formatReceivedAt(l.at, now),
                },
                {
                  key: "type",
                  header: "유형",
                  align: "left",
                  cell: () => "주기통신",
                },
                {
                  key: "result",
                  header: "결과",
                  align: "left",
                  cell: (l) =>
                    l.result === "success" ? (
                      <StatusBadge tone="ok">성공</StatusBadge>
                    ) : l.result === "duplicate" ? (
                      <StatusBadge tone="warning">중복</StatusBadge>
                    ) : (
                      <StatusBadge tone="critical">실패</StatusBadge>
                    ),
                },
                {
                  key: "ms",
                  header: "응답시간",
                  cell: (l) => formatResponseMs(l.responseMs),
                },
                {
                  key: "message",
                  header: "메시지",
                  align: "left",
                  cell: (l) => l.message,
                },
              ]}
              rows={data?.items ?? []}
              rowKey={(l) => l.id}
              empty="조건에 맞는 로그가 없습니다."
            />
            {data && (
              <Pagination
                page={data.page}
                size={data.size}
                total={data.total}
                onChange={(page) => go({ ...applied, page })}
              />
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
