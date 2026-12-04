"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { acknowledgeAlarm } from "@/api/alarms";
import { ApiError } from "@/api/client";
import type { Alarm } from "@/api/types";
import { Button, Panel, StatusBadge, Textarea } from "@/components/ui";
import {
  ALARM_LEVEL_LABEL,
  ALARM_LEVEL_TONE,
  ALARM_TYPE_LABEL,
} from "@/features/alarm/rules";
import { alarmTarget, formatEventTime } from "./labels";

/** 조치 내용 최대 글자 수 (ALM-002) */
export const MEMO_MAX = 500;

/** 알람 관련 조회(미확인 건수, 최근 알람, 대시보드, 이력)를 모두 다시 받는다. */
export const invalidateAlarms = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({
    predicate: (q) =>
      q.queryKey[0] === "business" &&
      (q.queryKey[2] === "alarms" || q.queryKey[2] === "dashboard"),
  });

type AckPanelProps = {
  /** 주소에서 고른 알람 id. 없으면 빈 문자열 */
  selectedId: string;
  /** 현재 목록에서 찾은 알람 */
  alarm: Alarm | null;
  /** 목록을 받는 중 */
  loading: boolean;
  now: Date;
};

/** 알람 확인·조치 (ALM-002). 관리자·운영자만 */
export function AckPanel({ selectedId, alarm, loading, now }: AckPanelProps) {
  // 확인 처리 뒤 목록(미확인 조건 등)에서 빠져도 처리 결과를 계속 보여 준다.
  const [kept, setKept] = useState(alarm);
  if (alarm && alarm !== kept) setKept(alarm);
  const shown = alarm ?? (kept?.id === selectedId ? kept : null);
  const missing = Boolean(selectedId) && !shown && !loading;
  return (
    <Panel title="알람 확인·조치">
      {shown ? (
        <AlarmAck key={shown.id} alarm={shown} now={now} />
      ) : (
        <p className="text-sm text-mu">
          {missing
            ? "선택한 알람이 현재 목록에 없습니다. 조회 조건을 확인하세요."
            : "목록에서 알람을 선택하면 확인 처리하거나 조치 기록을 볼 수 있습니다."}
        </p>
      )}
    </Panel>
  );
}

function AlarmAck({ alarm, now }: { alarm: Alarm; now: Date }) {
  const memoId = useId();
  const hintId = useId();
  const client = useQueryClient();
  const [memo, setMemo] = useState("");
  const [touched, setTouched] = useState(false);
  const mutation = useMutation({
    mutationFn: () => acknowledgeAlarm(alarm.id, memo.trim()),
    onSuccess: () => invalidateAlarms(client),
  });
  const ack = alarm.ack ?? mutation.data?.ack ?? null;
  const empty = memo.trim() === "";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (empty || memo.length > MEMO_MAX) return;
    mutation.mutate();
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <p className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={ALARM_LEVEL_TONE[alarm.level]}>
            {ALARM_LEVEL_LABEL[alarm.level]}
          </StatusBadge>
          <b>
            {alarm.plantName} · {ALARM_TYPE_LABEL[alarm.type]}
          </b>
          <span className="text-mu">{alarmTarget(alarm)}</span>
        </p>
        <p className="mt-1 text-xs text-mu">
          {formatEventTime(alarm.occurredAt, now)} 발생 ·{" "}
          {alarm.resolvedAt
            ? `${formatEventTime(alarm.resolvedAt, now)} 해제`
            : "해제 전"}
        </p>
      </div>

      {ack ? (
        <dl
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2"
          aria-label="확인 기록"
        >
          <dt className="text-mu">확인자</dt>
          <dd>{ack.by}</dd>
          <dt className="text-mu">확인 시각</dt>
          <dd>{formatEventTime(ack.at, now)}</dd>
          <dt className="text-mu">조치 내용</dt>
          <dd className="break-words whitespace-pre-wrap">{ack.memo}</dd>
        </dl>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
          <label htmlFor={memoId} className="text-xs text-mu">
            조치 내용 <span aria-hidden="true">*</span>
          </label>
          <Textarea
            id={memoId}
            rows={4}
            value={memo}
            maxLength={MEMO_MAX}
            required
            aria-invalid={touched && empty}
            aria-describedby={hintId}
            placeholder="확인한 내용과 조치를 입력하세요"
            onChange={(e) => setMemo(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id={hintId} className="text-xs text-mu" aria-live="polite">
              {touched && empty ? (
                <span className="text-cr">조치 내용을 입력하세요.</span>
              ) : (
                `필수 · ${memo.length} / ${MEMO_MAX}자`
              )}
            </span>
            <Button
              type="submit"
              variant="primary"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "처리 중" : "확인 처리"}
            </Button>
          </div>
          {mutation.isError && (
            <p role="alert" className="text-xs text-cr">
              {mutation.error instanceof ApiError
                ? mutation.error.message
                : "확인 처리에 실패했습니다. 잠시 후 다시 시도하세요."}
            </p>
          )}
        </form>
      )}
      {mutation.isSuccess && (
        <p role="status" className="text-xs text-mu">
          확인 처리했습니다.
        </p>
      )}
    </div>
  );
}
