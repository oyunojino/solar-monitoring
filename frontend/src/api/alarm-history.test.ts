import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoAlarmSettings } from "@/mocks/data/alarms";
import { alarmStreamSettings } from "@/mocks/handlers/alarms";
import { loginAs } from "@/test/auth";
import { acknowledgeAlarm, getAlarms, getUnreadAlarmCount } from "./alarms";
import { apiStream } from "./client";
import { getControlRequesters, getControls } from "./controls";
import { readEventStream, type SseMessage } from "./sse";
import type { Alarm } from "./types";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
const RANGE = { from: "2026-11-04", to: "2026-12-03" };

describe("가짜 API: 알람 이력 (HIS-001)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("기간 안의 알람을 발생 시각 최신순으로 20건씩", async () => {
    loginAs("admin");
    const page1 = await getAlarms({ businessId: "biz-gaon", ...RANGE });
    expect(page1.page).toBe(1);
    expect(page1.size).toBe(20);
    expect(page1.total).toBeGreaterThan(20);
    expect(page1.items).toHaveLength(20);
    const times = page1.items.map((a) => a.occurredAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(page1.items[0].id).toBe("al-1");

    const last = Math.ceil(page1.total / 20);
    const lastPage = await getAlarms({
      businessId: "biz-gaon",
      ...RANGE,
      page: last,
    });
    expect(lastPage.items.length).toBe(page1.total - (last - 1) * 20);
    expect(
      new Date(lastPage.items.at(-1)!.occurredAt) >= new Date(2026, 10, 4),
    ).toBe(true);
  });

  it("지난 알람은 발생·해제 규칙으로 만든다: 모두 해제되고 확인 기록이 있다", async () => {
    loginAs("admin");
    const { items } = await getAlarms({
      businessId: "biz-gaon",
      ...RANGE,
      ack: "acked",
      page: 2,
    });
    for (const a of items) {
      expect(a.ack).not.toBeNull();
      if (a.id.startsWith("h-")) {
        const minutes =
          (new Date(a.resolvedAt!).getTime() -
            new Date(a.occurredAt).getTime()) /
          60_000;
        expect(minutes).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it("발전소, 유형, 등급, 확인 여부로 거른다", async () => {
    loginAs("admin");
    const filtered = await getAlarms({
      businessId: "biz-gaon",
      ...RANGE,
      plantId: "p-deulnyeok",
      type: "comm_loss",
      level: "warning",
      ack: "unacked",
    });
    expect(filtered.items.map((a) => a.id)).toEqual(["al-2"]);
  });

  it("운영자는 담당 발전소만, 고객은 본인 발전소만", async () => {
    loginAs("operator");
    const { items } = await getAlarms({ businessId: "biz-gaon", ...RANGE });
    expect(new Set(items.map((a) => a.plantId))).toEqual(
      new Set(
        items
          .map((a) => a.plantId)
          .filter((id) =>
            ["p-haessal1", "p-haessal2", "p-deulnyeok", "p-baramgol"].includes(
              id,
            ),
          ),
      ),
    );
    await expect(
      getAlarms({ businessId: "biz-gaon", ...RANGE, plantId: "p-noeul" }),
    ).rejects.toMatchObject({
      status: 403,
    });
  });

  it("기간이 잘못되었거나 1년을 넘으면 400", async () => {
    loginAs("admin");
    await expect(
      getAlarms({
        businessId: "biz-gaon",
        from: "2026-12-03",
        to: "2026-12-01",
      }),
    ).rejects.toMatchObject({
      code: "INVALID_RANGE",
    });
    await expect(
      getAlarms({
        businessId: "biz-gaon",
        from: "2025-01-01",
        to: "2026-12-03",
      }),
    ).rejects.toMatchObject({
      code: "RANGE_TOO_LONG",
    });
  });
});

describe("가짜 API: 알람 확인·조치 (ALM-002)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("확인자, 시각, 조치 내용을 남기고 미확인 건수가 줄어든다", async () => {
    loginAs("operator");
    const before = await getUnreadAlarmCount("biz-gaon");
    const alarm = await acknowledgeAlarm("al-2", "  통신 모뎀 재부팅  ");
    expect(alarm.acknowledged).toBe(true);
    expect(alarm.ack).toEqual({
      by: "이운영",
      at: NOW.toISOString(),
      memo: "통신 모뎀 재부팅",
    });
    const after = await getUnreadAlarmCount("biz-gaon");
    expect(after.total).toBe(before.total - 1);
    expect(after.warning).toBe(before.warning - 1);

    const { items } = await getAlarms({
      businessId: "biz-gaon",
      ...RANGE,
      plantId: "p-deulnyeok",
      ack: "acked",
    });
    expect(items.find((a) => a.id === "al-2")?.ack?.memo).toBe(
      "통신 모뎀 재부팅",
    );
  });

  it("조치 내용이 없거나 500자를 넘으면 400, 이미 확인했으면 409", async () => {
    loginAs("admin");
    await expect(acknowledgeAlarm("al-1", "   ")).rejects.toMatchObject({
      status: 400,
      code: "INVALID_MEMO",
    });
    await expect(
      acknowledgeAlarm("al-1", "가".repeat(501)),
    ).rejects.toMatchObject({ code: "INVALID_MEMO" });
    await acknowledgeAlarm("al-1", "가".repeat(500));
    await expect(acknowledgeAlarm("al-1", "다시")).rejects.toMatchObject({
      status: 409,
    });
    await expect(acknowledgeAlarm("al-x", "메모")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("고객과 담당이 아닌 운영자는 확인할 수 없다", async () => {
    loginAs("customer");
    await expect(acknowledgeAlarm("al-6", "메모")).rejects.toMatchObject({
      status: 403,
    });
    loginAs("operator");
    await expect(acknowledgeAlarm("al-4", "메모")).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("가짜 API: 제어 이력 (HIS-001)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("요청 시각 최신순, 요청자·결과·인버터로 거른다", async () => {
    loginAs("admin");
    const all = await getControls({
      businessId: "biz-gaon",
      from: "2026-01-01",
      to: "2026-12-03",
    });
    expect(all.total).toBeGreaterThan(20);
    const times = all.items.map((c) => c.requestedAt);
    expect([...times].sort().reverse()).toEqual(times);

    const first = all.items[0];
    const byInverter = await getControls({
      businessId: "biz-gaon",
      from: "2026-01-01",
      to: "2026-12-03",
      inverterId: first.inverterId,
      requesterId: first.requester.id,
      result: first.result,
    });
    expect(
      byInverter.items.every(
        (c) => c.inverterId === first.inverterId && c.result === first.result,
      ),
    ).toBe(true);
    expect(byInverter.items[0].id).toBe(first.id);
    expect(await getControlRequesters()).toHaveLength(3);
  });

  it("고객은 제어 이력을 볼 수 없다", async () => {
    loginAs("customer");
    await expect(
      getControls({ businessId: "biz-narae", ...RANGE }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(getControlRequesters()).rejects.toMatchObject({ status: 403 });
  });
});

describe("가짜 API: 실시간 알람 스트림 (ALM-004)", () => {
  const original = { ...demoAlarmSettings };
  const originalStream = { ...alarmStreamSettings };
  beforeEach(() => {
    demoAlarmSettings.intervalMs = 150;
    alarmStreamSettings.tickMs = 20;
  });
  afterEach(() => {
    Object.assign(demoAlarmSettings, original);
    Object.assign(alarmStreamSettings, originalStream);
  });

  async function collect(headers: Record<string, string>, count: number) {
    const controller = new AbortController();
    const res = await apiStream("/api/alarms/stream?businessId=biz-gaon", {
      headers: { Accept: "text/event-stream", ...headers },
      signal: controller.signal,
    });
    expect(res.headers.get("Content-Type")).toBe("text/event-stream");
    const messages: SseMessage[] = [];
    await new Promise<void>((resolve) => {
      readEventStream(res.body!, (m) => {
        messages.push(m);
        if (messages.length >= count) {
          controller.abort();
          resolve();
        }
      }).catch(() => resolve());
    });
    return messages;
  }

  it("연결 뒤 생긴 알람을 새로고침 없이 보낸다", async () => {
    loginAs("admin");
    const messages = await collect({}, 2);
    expect(messages.map((m) => m.event)).toEqual(["alarm", "alarm"]);
    const alarms = messages.map((m) => JSON.parse(m.data) as Alarm);
    expect(alarms[0].id).toMatch(/^demo-\d+$/);
    expect(messages[0].id).toBe(alarms[0].id);
    expect(alarms[0].acknowledged).toBe(false);
    expect(alarms.map((a) => a.type)).not.toEqual([
      alarms[0].type,
      alarms[0].type,
    ]);
  }, 10_000);

  it("Last-Event-ID 뒤에 생긴 알람(놓친 알람)부터 보낸다", async () => {
    loginAs("admin");
    const [first] = await collect({}, 1);
    await new Promise((r) => setTimeout(r, 600));
    const reconnectedAt = Date.now();
    const [missed] = await collect({ "Last-Event-ID": first.id! }, 1);
    const seq = (id: string) => Number(id.slice("demo-".length));
    expect(seq(missed.id!)).toBeGreaterThan(seq(first.id!));
    // 다시 연결하기 전에 생긴 알람을 바로 받는다.
    expect(
      new Date((JSON.parse(missed.data) as Alarm).occurredAt).getTime(),
    ).toBeLessThan(reconnectedAt);
  }, 10_000);

  it("권한 밖 사업자는 403", async () => {
    loginAs("operator");
    await expect(
      apiStream("/api/alarms/stream?businessId=biz-narae"),
    ).rejects.toMatchObject({ status: 403 });
  });
});
