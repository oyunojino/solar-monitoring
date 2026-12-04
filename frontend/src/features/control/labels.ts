import type { ControlRequestStatus, InverterControlStatus } from "@/api/types";
import type { StatusTone } from "@/components/ui";

export const COMM_BADGE: Record<
  InverterControlStatus["commStatus"],
  { tone: StatusTone; label: string }
> = {
  normal: { tone: "ok", label: "통신 정상" },
  abnormal: { tone: "old", label: "OLD" },
};

/** "정상 9 · OLD 1" (0건은 뺀다) */
export function commSummary(
  inverters: readonly InverterControlStatus[],
): string {
  const ok = inverters.filter((i) => i.commStatus === "normal").length;
  const old = inverters.length - ok;
  return (
    [ok && `정상 ${ok}`, old && `OLD ${old}`].filter(Boolean).join(" · ") ||
    "인버터 없음"
  );
}

export const REQUEST_STATUS: Record<
  ControlRequestStatus,
  { tone: StatusTone; label: string }
> = {
  requested: { tone: "ok", label: "요청" },
  sending: { tone: "info", label: "전송 중" },
  success: { tone: "ok", label: "성공" },
  failure: { tone: "critical", label: "실패" },
  timeout: { tone: "warning", label: "시간초과" },
};

export const isFinished = (s: ControlRequestStatus) =>
  s !== "requested" && s !== "sending";
