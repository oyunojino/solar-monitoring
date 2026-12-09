"use client";

import { type FormEvent, useState } from "react";
import type { PlantListItem } from "@/api/types";
import { Button, Input, Select } from "@/components/ui";
import { periodKey } from "@/domain/monitoring/period";
import { ALARM_LEVEL_LABEL, ALARM_TYPE_LABEL } from "@/features/alarm/rules";
import { clampRange, type HistoryParams, inverterLabel } from "./conditions";
import {
  ALARM_TYPE_ORDER,
  CONTROL_RESULT,
  CONTROL_RESULT_ORDER,
} from "./labels";
import { useControlRequesters } from "./queries";

type HistoryFiltersProps = {
  /** 적용된 조건. 바뀌면 key로 다시 만든다. */
  applied: HistoryParams;
  plants: readonly PlantListItem[];
  now: Date;
  /** 인버터 조건의 표시 이름(조회된 이력에서). 모르면 없음 */
  inverterName?: string;
  onSubmit: (p: HistoryParams) => void;
};

/** 조회 조건 (HIS-001). [조회]를 눌러야 반영되고 1페이지부터 다시 본다. */
export function HistoryFilters({
  applied,
  plants,
  now,
  inverterName,
  onSubmit,
}: HistoryFiltersProps) {
  const [draft, setDraft] = useState(applied);
  const requesters = useControlRequesters(applied.tab === "control");
  const set = <K extends keyof HistoryParams>(
    key: K,
    value: HistoryParams[K],
  ) => setDraft((d) => ({ ...d, [key]: value }));
  const today = periodKey("day", now);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...draft,
      ...clampRange(draft.from, draft.to, now),
      // 발전소를 바꾸면 인버터 조건은 풀린다.
      inverterId: draft.plantId === applied.plantId ? draft.inverterId : "",
      page: 1,
    });
  };

  return (
    <form
      aria-label="조회 조건"
      onSubmit={submit}
      className="flex flex-wrap items-center gap-3 rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
    >
      <span className="flex items-center gap-2">
        <Input
          type="date"
          aria-label="시작일"
          value={draft.from}
          max={draft.to || today}
          required
          onChange={(e) => set("from", e.target.value)}
        />
        <span aria-hidden="true">~</span>
        <Input
          type="date"
          aria-label="종료일"
          value={draft.to}
          min={draft.from}
          max={today}
          required
          onChange={(e) => set("to", e.target.value)}
        />
      </span>
      <Select
        aria-label="발전소"
        value={draft.plantId}
        onChange={(e) => set("plantId", e.target.value)}
      >
        <option value="">전체 발전소</option>
        {plants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      {draft.tab === "alarm" ? (
        <>
          <Select
            aria-label="유형"
            value={draft.type}
            onChange={(e) =>
              set("type", e.target.value as HistoryParams["type"])
            }
          >
            <option value="">전체 유형</option>
            {ALARM_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {ALARM_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="등급"
            value={draft.level}
            onChange={(e) =>
              set("level", e.target.value as HistoryParams["level"])
            }
          >
            <option value="">전체 등급</option>
            {(["critical", "warning", "info"] as const).map((l) => (
              <option key={l} value={l}>
                {ALARM_LEVEL_LABEL[l]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="확인 여부"
            value={draft.ack}
            onChange={(e) => set("ack", e.target.value as HistoryParams["ack"])}
          >
            <option value="">전체</option>
            <option value="unacked">미확인</option>
            <option value="acked">확인</option>
          </Select>
        </>
      ) : (
        <>
          <Select
            aria-label="요청자"
            value={draft.requesterId}
            onChange={(e) => set("requesterId", e.target.value)}
          >
            <option value="">전체 요청자</option>
            {requesters.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="결과"
            value={draft.result}
            onChange={(e) =>
              set("result", e.target.value as HistoryParams["result"])
            }
          >
            <option value="">전체 결과</option>
            {CONTROL_RESULT_ORDER.map((r) => (
              <option key={r} value={r}>
                {CONTROL_RESULT[r].label}
              </option>
            ))}
          </Select>
        </>
      )}
      {applied.inverterId && (
        <span className="inline-flex min-h-9 items-center gap-1 rounded-md border border-ac px-2.5 text-sm">
          {inverterLabel(applied.inverterId, inverterName)}만 보기
          <button
            type="button"
            aria-label={`${inverterLabel(applied.inverterId, inverterName)} 조건 해제`}
            className="rounded-sm px-1 text-mu hover:text-tx focus-visible:outline-2 focus-visible:outline-ac"
            onClick={() => onSubmit({ ...applied, inverterId: "", page: 1 })}
          >
            ×
          </button>
        </span>
      )}
      <Button type="submit" variant="primary">
        조회
      </Button>
    </form>
  );
}
