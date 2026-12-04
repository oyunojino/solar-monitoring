import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import type { Alarm } from "@/api/types";
import { server } from "@/mocks/node";
import { loginAs } from "@/test/auth";
import { reconnectDelayMs, runAlarmStream } from "./stream";

const encoder = new TextEncoder();
const sse = (text: string) =>
  new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(encoder.encode(text));
        c.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
const alarmEvent = (id: string) =>
  `id: ${id}\nevent: alarm\ndata: ${JSON.stringify({ id, level: "critical" })}\n\n`;

describe("실시간 알람 스트림 연결 (ALM-004)", () => {
  it("다시 연결하는 간격은 1초부터 두 배씩, 최대 30초", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(reconnectDelayMs)).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000,
    ]);
  });

  it("끊기면 마지막으로 받은 id를 Last-Event-ID로 보내 다시 연결한다", async () => {
    loginAs("admin");
    const seen: (string | null)[] = [];
    const auth: (string | null)[] = [];
    server.use(
      http.get("*/api/alarms/stream", ({ request }) => {
        seen.push(request.headers.get("Last-Event-ID"));
        auth.push(request.headers.get("Authorization"));
        return sse(alarmEvent(`demo-${seen.length}`));
      }),
    );
    const controller = new AbortController();
    const alarms: Alarm[] = [];
    const waits: number[] = [];
    await runAlarmStream({
      businessId: "biz-gaon",
      signal: controller.signal,
      onAlarm: (a) => {
        alarms.push(a);
        if (alarms.length === 3) controller.abort();
      },
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    expect(alarms.map((a) => a.id)).toEqual(["demo-1", "demo-2", "demo-3"]);
    expect(seen).toEqual([null, "demo-1", "demo-2"]);
    expect(auth.every((h) => h?.startsWith("Bearer "))).toBe(true);
    // 연결에 성공하면 대기 시간을 처음부터 센다.
    expect(waits).toEqual([1000, 1000]);
  });

  it("연결이 계속 실패하면 점점 길게 기다린다", async () => {
    loginAs("admin");
    server.use(
      http.get("*/api/alarms/stream", () => Response.json({}, { status: 503 })),
    );
    const controller = new AbortController();
    const waits: number[] = [];
    await runAlarmStream({
      businessId: "biz-gaon",
      signal: controller.signal,
      onAlarm: vi.fn(),
      wait: async (ms) => {
        waits.push(ms);
        if (waits.length === 3) controller.abort();
      },
    });
    expect(waits).toEqual([1000, 2000, 4000]);
  });

  it("권한이 없으면(403) 다시 연결하지 않는다", async () => {
    loginAs("operator");
    const wait = vi.fn();
    await runAlarmStream({
      businessId: "biz-narae",
      signal: new AbortController().signal,
      onAlarm: vi.fn(),
      wait,
    });
    expect(wait).not.toHaveBeenCalled();
  });
});
