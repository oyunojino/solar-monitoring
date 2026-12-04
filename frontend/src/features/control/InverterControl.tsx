"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { requestControl } from "@/api/controls";
import { ApiError } from "@/api/client";
import type { InverterControlStatus } from "@/api/types";
import { Button, cn, Input, Panel, Select, StatusBadge } from "@/components/ui";
import {
  type ControlInput,
  controlBlockReason,
  type PowerControlItem,
  reactiveLimitKvar,
  validateControl,
} from "@/domain/control/rules";
import { CONTROL_ITEM_LABEL, formatSetting } from "@/features/history/labels";
import { isFinished, REQUEST_STATUS } from "./labels";
import { useControlRequest } from "./queries";

const ITEMS: PowerControlItem[] = [
  "active_power",
  "reactive_power",
  "power_factor",
];

type Draft = {
  item: PowerControlItem;
  activeMode: "mppt" | "value";
  percent: string;
  kvar: string;
  direction: "lagging" | "leading";
  pf: string;
};

const INITIAL: Draft = {
  item: "active_power",
  activeMode: "value",
  percent: "100",
  kvar: "0.0",
  direction: "lagging",
  pf: "1.00",
};

function toInput(d: Draft): ControlInput {
  switch (d.item) {
    case "active_power":
      return d.activeMode === "mppt"
        ? { item: d.item, mode: "mppt" }
        : { item: d.item, mode: "value", percent: d.percent };
    case "reactive_power":
      return { item: d.item, kvar: d.kvar };
    case "power_factor":
      return { item: d.item, direction: d.direction, value: d.pf };
  }
}

/** 제어를 바꾼 뒤 다시 받을 조회: 제어 화면(현황·추이), 제어 이력 */
const invalidateControl = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({
    predicate: ({ queryKey: k }) =>
      k[0] === "business" &&
      ((k[2] === "plants" && k[4] === "control") || k[2] === "controls"),
  });

const segment = (on: boolean) =>
  cn(
    "min-h-9 rounded-md border border-ln px-3 text-sm",
    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac",
    on
      ? "bg-sf2 font-bold shadow-[inset_0_0_0_2px_var(--ac)]"
      : "text-mu hover:bg-sf2",
  );

/**
 * 인버터 제어 (CTL-006). 항목을 골라 값을 넣고, 확인 뒤 요청한다.
 * 진행: 요청 → 전송 중 → 성공/실패/시간초과(30초). 처리 중 중복 요청과 OLD 인버터는 막는다.
 */
export function InverterControl({
  inverter,
}: {
  inverter: InverterControlStatus;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();

  // 새로고침해도 처리 중인 요청을 이어서 보여 준다.
  const trackedId = requestId ?? inverter.pending?.id ?? null;
  const tracked = useControlRequest(trackedId);
  const status = tracked.data?.status ?? inverter.pending?.status ?? null;
  const pending = status !== null && !isFinished(status);

  const mutation = useMutation({
    mutationFn: () => {
      const result = validateControl(toInput(draft), inverter.activeKw);
      if (!result.ok) throw new Error(result.message);
      return requestControl({
        inverterId: inverter.id,
        item: draft.item,
        setting: result.setting,
      });
    },
    onSuccess: (req) => {
      client.setQueryData(["controls", "request", req.id], req);
      setRequestId(req.id);
    },
  });

  // 결과가 나오면 현황·추이·이력을 다시 받는다.
  const finished = status !== null && isFinished(status);
  useEffect(() => {
    if (finished) void invalidateControl(client);
  }, [finished, client]);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  const blockReason = controlBlockReason({
    commOk: inverter.commStatus === "normal",
    pending,
  });
  const limit = reactiveLimitKvar(inverter.activeKw);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError(null);
    setConfirming(false);
  };

  const ask = () => {
    const result = validateControl(toInput(draft), inverter.activeKw);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setConfirming(true);
  };
  const cancel = () => {
    setConfirming(false);
    applyRef.current?.focus();
  };
  const run = () => {
    setConfirming(false);
    mutation.mutate();
  };

  const summary = (() => {
    const r = validateControl(toInput(draft), inverter.activeKw);
    return r.ok
      ? `${CONTROL_ITEM_LABEL[draft.item]} ${formatSetting(r.setting)}`
      : "";
  })();
  const valueDisabled = blockReason !== null;
  const fieldProps = {
    id: inputId,
    type: "number" as const,
    inputMode: "decimal" as const,
    "aria-invalid": error !== null,
    "aria-describedby": [hintId, error ? errorId : null]
      .filter(Boolean)
      .join(" "),
    className: "w-[110px] text-right",
  };

  return (
    <Panel
      title="인버터 제어"
      actions={<span className="text-xs text-mu">시뮬레이터 대상</span>}
    >
      <div className="flex flex-col gap-[18px] text-sm">
        <div
          role="group"
          aria-label="제어 항목"
          className="flex flex-wrap gap-1.5"
        >
          {ITEMS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={draft.item === item}
              className={segment(draft.item === item)}
              onClick={() => set("item", item)}
            >
              {CONTROL_ITEM_LABEL[item]}
            </button>
          ))}
        </div>

        {draft.item === "active_power" && (
          <>
            <div
              role="group"
              aria-label="설정 방식"
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                aria-pressed={draft.activeMode === "mppt"}
                className={segment(draft.activeMode === "mppt")}
                onClick={() => set("activeMode", "mppt")}
              >
                MPPT (자동 최대출력)
              </button>
              <button
                type="button"
                aria-pressed={draft.activeMode === "value"}
                className={segment(draft.activeMode === "value")}
                onClick={() => set("activeMode", "value")}
              >
                Setting Value (지정값)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor={inputId} className="w-[120px] font-semibold">
                유효전력
              </label>
              <Input
                {...fieldProps}
                min={0}
                max={100}
                step={1}
                value={draft.percent}
                disabled={valueDisabled || draft.activeMode === "mppt"}
                onChange={(e) => set("percent", e.target.value)}
              />
              <span id={hintId} className="text-xs text-mu">
                {draft.activeMode === "mppt"
                  ? "출력 제한 없이 최대출력으로 운전"
                  : "% · 정격의 0~100"}
              </span>
            </div>
          </>
        )}

        {draft.item === "reactive_power" && (
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor={inputId} className="w-[120px] font-semibold">
              무효전력
            </label>
            <Input
              {...fieldProps}
              min={-limit}
              max={limit}
              step={0.1}
              value={draft.kvar}
              disabled={valueDisabled || limit === 0}
              onChange={(e) => set("kvar", e.target.value)}
            />
            <span id={hintId} className="text-xs text-mu">
              {limit === 0
                ? "유효전력이 없어 지정할 수 없습니다"
                : `kvar · -${limit.toFixed(1)} ~ ${limit.toFixed(1)} (역률 0.90 범위) · + 지상 − 진상`}
            </span>
          </div>
        )}

        {draft.item === "power_factor" && (
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor={inputId} className="w-[120px] font-semibold">
              역률
            </label>
            <Input
              {...fieldProps}
              min={0.9}
              max={1}
              step={0.01}
              value={draft.pf}
              disabled={valueDisabled}
              onChange={(e) => set("pf", e.target.value)}
            />
            <Select
              aria-label="지상 진상"
              value={draft.direction}
              disabled={valueDisabled}
              onChange={(e) =>
                set("direction", e.target.value as Draft["direction"])
              }
            >
              <option value="lagging">지상</option>
              <option value="leading">진상</option>
            </Select>
            <span id={hintId} className="text-xs text-mu">
              0.90~1.00
            </span>
          </div>
        )}

        {error && (
          <p id={errorId} className="text-xs text-cr">
            {error}
          </p>
        )}
        {blockReason && (
          <p
            className={cn(
              "font-semibold",
              inverter.commStatus === "normal" ? "text-mu" : "text-old",
            )}
          >
            {blockReason}
          </p>
        )}

        <div>
          <Button
            ref={applyRef}
            variant="primary"
            disabled={blockReason !== null || mutation.isPending}
            onClick={ask}
          >
            설정 적용 요청
          </Button>
        </div>

        {confirming && (
          <div
            role="alertdialog"
            aria-label="제어 확인"
            aria-describedby={`${inputId}-confirm`}
            className="flex flex-wrap items-center gap-2.5 rounded-lg border-[1.5px] border-wa p-3"
          >
            <StatusBadge tone="warning">확인</StatusBadge>
            <span id={`${inputId}-confirm`} className="flex-[1_1_220px]">
              <b>{inverter.name}</b>에 {summary}을(를) 전송합니다.
            </span>
            <Button ref={cancelRef} onClick={cancel}>
              취소
            </Button>
            <Button variant="primary" onClick={run}>
              실행
            </Button>
          </div>
        )}

        {mutation.isError && (
          <p role="alert" className="text-xs text-cr">
            {mutation.error instanceof ApiError ||
            mutation.error instanceof Error
              ? mutation.error.message
              : "제어 요청에 실패했습니다."}
          </p>
        )}

        {status && (
          <div
            role="status"
            aria-label="제어 진행"
            className="flex flex-wrap items-center gap-2"
          >
            <StatusBadge tone={REQUEST_STATUS.requested.tone}>요청</StatusBadge>
            <span aria-hidden="true">→</span>
            {status === "requested" ? (
              <span className="text-mu">전송 대기</span>
            ) : (
              <StatusBadge tone={REQUEST_STATUS.sending.tone}>
                전송 중
              </StatusBadge>
            )}
            {finished && (
              <>
                <span aria-hidden="true">→</span>
                <StatusBadge tone={REQUEST_STATUS[status].tone}>
                  {REQUEST_STATUS[status].label}
                </StatusBadge>
              </>
            )}
            <span className="text-xs text-mu">
              {finished
                ? ""
                : "→ 성공 / 실패 / 시간초과(30초) · 처리 중에는 중복 요청 차단"}
            </span>
          </div>
        )}
      </div>
    </Panel>
  );
}
