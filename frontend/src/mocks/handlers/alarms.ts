import { http } from "msw";
import type { AlarmLevel, AlarmListQuery, AlarmType } from "@/api/types";
import {
  buildAlarms,
  demoAlarmSettings,
  demoSequence,
  startDemoAlarms,
} from "../data/alarms";
import { db, type ListError } from "../data/db";
import { errorResponse, forbidden, withAuth } from "./http";

const businessIdOf = (request: Request) =>
  new URL(request.url).searchParams.get("businessId") ?? "";

export function listError(error: ListError): Response {
  if (error === "forbidden") return forbidden();
  if (error === "too_long") {
    return errorResponse(400, "RANGE_TOO_LONG", "조회 기간은 최대 1년입니다.");
  }
  return errorResponse(400, "INVALID_RANGE", "조회 기간이 올바르지 않습니다.");
}

const optional = <T extends string>(v: string | null) =>
  v ? (v as T) : undefined;

/** 실시간 알람 스트림 설정. 테스트에서 간격을 줄인다. */
export const alarmStreamSettings = {
  /** 새 데모 알람을 확인하는 간격 */
  tickMs: 1000,
  /** 연결 유지용 주석 간격 */
  heartbeatMs: 25_000,
};

const encoder = new TextEncoder();

export const alarmHandlers = [
  http.get(
    "*/api/alarms/unread-count",
    withAuth(({ request }, me) => {
      const count = db.unreadAlarmCount(me, businessIdOf(request));
      return count ? Response.json(count) : forbidden();
    }),
  ),

  /** 미확인 알람 최신순 */
  http.get(
    "*/api/alarms/recent",
    withAuth(({ request }, me) => {
      const alarms = db.alarmsFor(me, businessIdOf(request));
      if (!alarms) return forbidden();
      const limit = Number(
        new URL(request.url).searchParams.get("limit") ?? 10,
      );
      return Response.json(
        alarms.filter((a) => !a.acknowledged).slice(0, limit),
      );
    }),
  ),

  /**
   * 실시간 알람 (ALM-004). Server-Sent Events.
   * Last-Event-ID 헤더가 있으면 그 뒤에 생긴 알람부터 보낸다.
   */
  http.get(
    "*/api/alarms/stream",
    withAuth(({ request }, me) => {
      const visible = db.visiblePlantIds(me, businessIdOf(request));
      if (!visible) return forbidden();
      startDemoAlarms(new Date());

      const lastSeq = demoSequence(request.headers.get("Last-Event-ID"));
      let sentUpTo =
        lastSeq ??
        (demoAlarmSettings.intervalMs > 0
          ? Math.floor(Date.now() / demoAlarmSettings.intervalMs)
          : 0);
      const timers: ReturnType<typeof setInterval>[] = [];
      const openedAt = Date.now() - 1000;
      const sentSim = new Set<string>();

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (text: string) => {
            try {
              controller.enqueue(encoder.encode(text));
            } catch {
              // 이미 닫힌 스트림
            }
          };
          const flush = () => {
            const all = buildAlarms(new Date());
            const fresh = all
              .filter((a) => (demoSequence(a.id) ?? -1) > sentUpTo)
              .reverse();
            for (const alarm of fresh) {
              sentUpTo = Math.max(sentUpTo, demoSequence(alarm.id)!);
              if (!visible.has(alarm.plantId)) continue;
              send(
                `id: ${alarm.id}\nevent: alarm\ndata: ${JSON.stringify(alarm)}\n\n`,
              );
            }
            // 시뮬레이터 알람(SIM-002, 003): 연결한 뒤에 발생한 것만 한 번씩 보낸다.
            const sim = all
              .filter(
                (a) =>
                  a.id.startsWith("sim-") &&
                  !sentSim.has(a.id) &&
                  new Date(a.occurredAt).getTime() >= openedAt &&
                  visible.has(a.plantId),
              )
              .reverse();
            for (const alarm of sim) {
              sentSim.add(alarm.id);
              send(`event: alarm\ndata: ${JSON.stringify(alarm)}\n\n`);
            }
          };
          send("retry: 3000\n: connected\n\n");
          flush();
          timers.push(setInterval(flush, alarmStreamSettings.tickMs));
          timers.push(
            setInterval(
              () => send(": ping\n\n"),
              alarmStreamSettings.heartbeatMs,
            ),
          );
          request.signal.addEventListener("abort", () => {
            timers.forEach(clearInterval);
            try {
              controller.close();
            } catch {
              // 이미 닫힘
            }
          });
        },
        cancel() {
          timers.forEach(clearInterval);
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      });
    }),
  ),

  /** 알람 이력 (HIS-001) */
  http.get(
    "*/api/alarms",
    withAuth(({ request }, me) => {
      const p = new URL(request.url).searchParams;
      const query: AlarmListQuery = {
        businessId: p.get("businessId") ?? "",
        from: p.get("from") ?? "",
        to: p.get("to") ?? "",
        plantId: optional(p.get("plantId")),
        type: optional<AlarmType>(p.get("type")),
        level: optional<AlarmLevel>(p.get("level")),
        ack: optional<"acked" | "unacked">(p.get("ack")),
        page: Number(p.get("page") ?? 1),
      };
      const page = db.alarmPage(me, query);
      return typeof page === "string" ? listError(page) : Response.json(page);
    }),
  ),

  /** 알람 확인·조치 (ALM-002) */
  http.post(
    "*/api/alarms/:alarmId/ack",
    withAuth(async ({ request }, me) => {
      const alarmId = decodeURIComponent(
        new URL(request.url).pathname.split("/")[3] ?? "",
      );
      const body = (await request.json().catch(() => ({}))) as {
        memo?: unknown;
      };
      const result = db.acknowledgeAlarm(
        me,
        alarmId,
        typeof body.memo === "string" ? body.memo : "",
      );
      if (result === "forbidden") return forbidden();
      if (result === "not_found") {
        return errorResponse(
          404,
          "ALARM_NOT_FOUND",
          "알람을 찾을 수 없습니다.",
        );
      }
      if (result === "already") {
        return errorResponse(
          409,
          "ALREADY_ACKNOWLEDGED",
          "이미 확인한 알람입니다.",
        );
      }
      if (result === "invalid_memo") {
        return errorResponse(
          400,
          "INVALID_MEMO",
          "조치 내용을 500자 이내로 입력하세요.",
        );
      }
      return Response.json(result);
    }),
  ),
];
