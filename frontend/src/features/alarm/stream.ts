import { ApiError, apiStream } from "@/api/client";
import { readEventStream } from "@/api/sse";
import type { Alarm } from "@/api/types";

/** 다시 연결할 때 기다리는 시간: 1, 2, 4, 8, 16, 30, 30, ... 초 */
export const reconnectDelayMs = (attempt: number) =>
  Math.min(30_000, 1000 * 2 ** attempt);

type StreamOptions = {
  businessId: string;
  signal: AbortSignal;
  onAlarm: (alarm: Alarm) => void;
  /** 연결될 때마다(처음, 다시 연결) */
  onOpen?: () => void;
  /** 기다리는 함수(테스트에서 바꾼다) */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
};

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/**
 * 실시간 알람 스트림 (ALM-004).
 * EventSource는 Authorization 헤더를 보낼 수 없어 fetch 스트림으로 읽는다.
 * 끊기면 점점 길게 기다렸다 다시 연결하고, 마지막으로 받은 id(Last-Event-ID) 뒤부터 받는다.
 * 권한이 없거나(403) 로그인이 풀리면(갱신 실패 401) 멈춘다. signal로 끝낸다.
 */
export async function runAlarmStream({
  businessId,
  signal,
  onAlarm,
  onOpen,
  wait = sleep,
}: StreamOptions) {
  let lastEventId: string | null = null;
  let attempt = 0;
  while (!signal.aborted) {
    try {
      const res = await apiStream(
        `/api/alarms/stream?businessId=${encodeURIComponent(businessId)}`,
        {
          headers: lastEventId
            ? { Accept: "text/event-stream", "Last-Event-ID": lastEventId }
            : { Accept: "text/event-stream" },
          signal,
        },
      );
      attempt = 0;
      onOpen?.();
      await readEventStream(res.body!, (m) => {
        if (m.id) lastEventId = m.id;
        if (m.event === "alarm") onAlarm(JSON.parse(m.data) as Alarm);
      });
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403))
        return;
    }
    if (signal.aborted) return;
    await wait(reconnectDelayMs(attempt++), signal);
  }
}
