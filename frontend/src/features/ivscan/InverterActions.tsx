"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { requestControl } from "@/api/controls";
import { ApiError } from "@/api/client";
import { requestIvScan } from "@/api/ivscans";
import type { InverterControlStatus } from "@/api/types";
import { Button, Panel, StatusBadge, StatusIcon } from "@/components/ui";
import {
  ACTION_LABEL,
  actionBlockReasons,
  type InverterAction,
  isScanFinished,
  SCAN_STATUS_LABEL,
  scanConditions,
} from "@/domain/control/ivscan";
import { isFinished, REQUEST_STATUS } from "@/features/control/labels";
import {
  invalidateControl,
  useControlRequest,
} from "@/features/control/queries";
import { CONTROL_ITEM_LABEL } from "@/features/history/labels";
import { useIvScan } from "./queries";

/** 목적격 조사: 기동을, 정지를, IV 스캔을 */
const OBJECT: Record<InverterAction, string> = {
  start: "기동을",
  stop: "정지를",
  scan: "IV 스캔을",
};

type Tracked =
  { kind: "control"; id: string } | { kind: "scan"; id: string } | null;

/**
 * 인버터 기동·정지 (IVS-005)와 IV 스캔 (IVS-006).
 * 확인 뒤 실행한다. 기동·정지: 요청 → 전송 → 성공/실패/시간초과(30초), IV 스캔: 대기 → 진행 → 완료/실패(3분)
 */
export function InverterActions({
  inverter,
  irradianceWm2,
}: {
  inverter: InverterControlStatus;
  irradianceWm2: number | null;
}) {
  const client = useQueryClient();
  const [asking, setAsking] = useState<InverterAction | null>(null);
  const [tracked, setTracked] = useState<Tracked>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLButtonElement | null>(null);

  // 새로고침해도 처리 중인 요청을 이어서 보여 준다.
  const current: Tracked =
    tracked ??
    (inverter.pendingScan
      ? { kind: "scan", id: inverter.pendingScan.id }
      : inverter.pending
        ? { kind: "control", id: inverter.pending.id }
        : null);
  const control = useControlRequest(
    current?.kind === "control" ? current.id : null,
  );
  const scan = useIvScan(current?.kind === "scan" ? current.id : null);
  const request =
    current?.kind === "control" ? (control.data ?? inverter.pending) : null;
  const scanState =
    current?.kind === "scan" ? (scan.data ?? inverter.pendingScan) : null;
  const finished = request
    ? isFinished(request.status)
    : scanState
      ? isScanFinished(scanState.status)
      : false;
  const busy = (request !== null || scanState !== null) && !finished;

  useEffect(() => {
    if (finished) void invalidateControl(client);
  }, [finished, client]);
  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  const commOk = inverter.commStatus === "normal";
  const conditions = scanConditions({
    commOk,
    dcCurrentA: inverter.dcCurrentA,
    irradianceWm2,
  });
  const reasons = actionBlockReasons({
    commOk,
    stopped: inverter.stopped,
    busy,
    conditions,
  });

  const mutation = useMutation({
    mutationFn: async (action: InverterAction): Promise<Tracked> => {
      if (action === "scan") {
        const s = await requestIvScan(inverter.id);
        client.setQueryData(["iv-scan", s.id], s);
        return { kind: "scan", id: s.id };
      }
      const r = await requestControl({
        inverterId: inverter.id,
        item: action === "start" ? "inverter_start" : "inverter_stop",
        setting: null,
      });
      client.setQueryData(["controls", "request", r.id], r);
      return { kind: "control", id: r.id };
    },
    onSuccess: setTracked,
  });

  const ask = (action: InverterAction, button: HTMLButtonElement) => {
    returnRef.current = button;
    setAsking(action);
  };
  const cancel = () => {
    setAsking(null);
    returnRef.current?.focus();
  };
  const run = () => {
    if (!asking) return;
    mutation.mutate(asking);
    setAsking(null);
  };

  const actionButton = (action: InverterAction, className?: string) => (
    <Button
      className={className}
      disabled={reasons[action] !== null || mutation.isPending}
      aria-describedby={
        reasons[action] ? `${inverter.id}-${action}-reason` : undefined
      }
      onClick={(e) => ask(action, e.currentTarget)}
    >
      {action === "scan" ? "IV 스캔 실행" : `${ACTION_LABEL[action]} 요청`}
    </Button>
  );

  const common = !commOk || busy ? reasons.start : null;

  return (
    <Panel
      title="기동·정지 / IV 스캔"
      actions={<span className="text-xs text-mu">시뮬레이터 대상</span>}
    >
      <div className="flex flex-col gap-3.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {actionButton("start")}
          {actionButton("stop")}
          {actionButton("scan", "ml-auto max-sm:ml-0")}
        </div>

        <ul
          aria-label="스캔 조건"
          className="flex flex-wrap gap-x-5 gap-y-1.5 text-mu"
        >
          <li className="font-semibold">스캔 조건</li>
          {conditions.map((c) => (
            <li key={c.key} className="inline-flex items-center gap-1.5">
              <span className={c.met ? "text-ok" : "text-wa"}>
                <StatusIcon tone={c.met ? "ok" : "warning"} />
              </span>
              {c.text}
            </li>
          ))}
        </ul>

        <div className="flex min-h-16 flex-col gap-2">
          {common ? (
            <p
              id={`${inverter.id}-start-reason`}
              className={
                commOk ? "font-semibold text-mu" : "font-semibold text-old"
              }
            >
              {!commOk && (
                <StatusBadge tone="old" className="mr-1.5">
                  OLD
                </StatusBadge>
              )}
              {common}
            </p>
          ) : (
            <ul className="text-xs text-mu">
              {(["start", "stop", "scan"] as const)
                .filter((a) => reasons[a])
                .map((a) => (
                  <li key={a} id={`${inverter.id}-${a}-reason`}>
                    {ACTION_LABEL[a]}: {reasons[a]}
                  </li>
                ))}
            </ul>
          )}

          {asking && (
            <div
              role="alertdialog"
              aria-label="실행 확인"
              className="flex flex-wrap items-center gap-2.5 rounded-lg border-[1.5px] border-wa p-3"
            >
              <StatusBadge tone="warning">확인</StatusBadge>
              <span className="flex-[1_1_220px]">
                <b>{inverter.name}</b> {OBJECT[asking]} 실행할까요?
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
              {mutation.error instanceof ApiError
                ? mutation.error.message
                : "요청에 실패했습니다."}
            </p>
          )}

          {request && (
            <div
              role="status"
              aria-label="진행 상태"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="font-semibold">
                {CONTROL_ITEM_LABEL[request.item]}
              </span>
              <StatusBadge tone="ok">요청</StatusBadge>
              <span aria-hidden="true">→</span>
              {request.status === "requested" ? (
                <span className="text-mu">전송 대기</span>
              ) : (
                <StatusBadge tone="info">전송 중</StatusBadge>
              )}
              {finished && (
                <>
                  <span aria-hidden="true">→</span>
                  <StatusBadge tone={REQUEST_STATUS[request.status].tone}>
                    {REQUEST_STATUS[request.status].label}
                  </StatusBadge>
                </>
              )}
              {!finished && (
                <span className="text-xs text-mu">
                  → 성공 / 실패 / 시간초과(30초)
                </span>
              )}
            </div>
          )}

          {scanState && (
            <div
              role="status"
              aria-label="진행 상태"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="font-semibold">IV 스캔</span>
              <StatusBadge
                tone={scanState.status === "waiting" ? "neutral" : "info"}
              >
                {SCAN_STATUS_LABEL.waiting}
              </StatusBadge>
              {scanState.status !== "waiting" && (
                <>
                  <span aria-hidden="true">→</span>
                  <StatusBadge tone="info">
                    {SCAN_STATUS_LABEL.running}
                  </StatusBadge>
                </>
              )}
              {finished && (
                <>
                  <span aria-hidden="true">→</span>
                  <StatusBadge
                    tone={scanState.status === "completed" ? "ok" : "critical"}
                  >
                    {SCAN_STATUS_LABEL[scanState.status]}
                  </StatusBadge>
                </>
              )}
              {!finished && (
                <span className="text-xs text-mu">
                  → 완료 / 실패 · 제한시간 3분
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
