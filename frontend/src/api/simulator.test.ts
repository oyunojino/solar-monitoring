import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { getAlarms } from "./alarms";
import { ApiError } from "./client";
import { getPlantControl } from "./controls";
import { getRtuLogs } from "./equipment";
import { getMlpeRealtime } from "./mlpe";
import { getPlantRealtime } from "./plants";
import {
  getInjections,
  getMyProfile,
  getSimulator,
  injectSimulator,
  setSimWeather,
  startSimulator,
  stopSimulator,
} from "./simulator";

const M = 60_000;
let now = new Date(2026, 11, 3, 12, 0, 0);
const at = (minutes: number) => {
  now = new Date(2026, 11, 3, 12, minutes, 0);
  vi.setSystemTime(now);
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(0);
});
afterEach(() => vi.useRealTimers());

const fails = async (p: Promise<unknown>) => {
  const e = (await p.catch((err: unknown) => err)) as ApiError;
  expect(e).toBeInstanceOf(ApiError);
  return { status: e.status, code: e.code, message: e.message };
};
const plantAlarms = async (plantId: string) =>
  (
    await getAlarms({
      businessId: "biz-gaon",
      from: "2026-12-03",
      to: "2026-12-03",
      plantId,
    })
  ).items;

describe("가짜 API: 마이페이지 (MY-002, 003)", () => {
  it("내 정보와 소속 사업자 상세", async () => {
    loginAs("customer");
    expect(await getMyProfile()).toEqual({
      account: {
        loginId: "customer",
        name: "박고객",
        role: "customer",
        phone: "010-0000-0003",
        email: "customer@example.com",
        businessName: "나래솔라(가상)",
      },
      business: expect.objectContaining({
        id: "biz-narae",
        name: "나래솔라(가상)",
        kind: "개인",
        registrationNo: "000-00-00002",
      }),
    });
  });
});

describe("가짜 API: 시뮬레이터 (SIM-001 ~ 003)", () => {
  it("관리자만, 사업자의 발전소, 처음에는 모두 실행 중·날씨 자동, 주기 300초", async () => {
    loginAs("operator");
    expect((await fails(getSimulator("biz-gaon"))).status).toBe(403);
    loginAs("admin");
    const s = await getSimulator("biz-gaon");
    expect(s.intervalSec).toBe(300);
    expect(s.plants.map((p) => p.plantName)).toContain("햇살1발전소");
    expect(s.plants.find((p) => p.plantId === "p-haessal1")).toEqual({
      plantId: "p-haessal1",
      plantName: "햇살1발전소",
      running: true,
      since: null,
      weather: "auto",
      inverterCount: 10,
      rtuName: "RTU-001",
    });
  });

  it("정지하면 수신이 멈춰 통신 비정상, 10분 뒤 통신 두절 알람. 다시 시작하면 정상", async () => {
    loginAs("admin");
    expect((await getPlantRealtime("p-haessal1")).comm.status).toBe("normal");
    expect((await stopSimulator("p-haessal1")).running).toBe(false);
    at(20);
    const rt = await getPlantRealtime("p-haessal1");
    expect(rt.comm.status).toBe("abnormal");
    const lost = (await plantAlarms("p-haessal1")).find((a) =>
      a.id.startsWith("sim-stop"),
    );
    expect(lost).toMatchObject({
      type: "comm_loss",
      message: "RTU 통신 두절",
      resolvedAt: null,
    });
    expect(
      new Date(lost!.occurredAt).getTime() -
        new Date(2026, 11, 3, 12, 0).getTime(),
    ).toBe(10 * M);
    const logs = await getRtuLogs("rtu-p-haessal1", {
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(logs.items[0]).toMatchObject({
      result: "failure",
      message: "응답 없음",
    });

    const started = await startSimulator("p-haessal1");
    expect(started).toMatchObject({ running: true, since: now.toISOString() });
    at(35);
    expect((await getPlantRealtime("p-haessal1")).comm.status).toBe("normal");
    at(45);
    expect(
      (await plantAlarms("p-haessal1")).find((a) =>
        a.id.startsWith("sim-stop"),
      )!.resolvedAt,
    ).not.toBeNull();
  });

  it("주입: 정지 중이면 거절, 장애는 출력 0과 인버터 고장 알람, 같은 대상 중복 주입 거절", async () => {
    loginAs("admin");
    await stopSimulator("p-haessal2");
    expect(
      await fails(
        injectSimulator({
          plantId: "p-haessal2",
          target: { kind: "inverter", inverter: 1 },
          type: "fault",
          minutes: 10,
        }),
      ),
    ).toMatchObject({
      status: 409,
      code: "SIMULATOR_STOPPED",
      message: "시뮬레이터를 먼저 시작하세요.",
    });
    await startSimulator("p-haessal2");
    expect(
      (
        await fails(
          injectSimulator({
            plantId: "p-haessal2",
            target: { kind: "rtu" },
            type: "fault",
            minutes: 10,
          }),
        )
      ).message,
    ).toBe("대상에 맞는 유형을 고르세요.");
    expect(
      (
        await fails(
          injectSimulator({
            plantId: "p-haessal2",
            target: { kind: "inverter", inverter: 1 },
            type: "fault",
            minutes: 61,
          }),
        )
      ).message,
    ).toBe("1~60분 사이 정수로 입력하세요.");

    const j = await injectSimulator({
      plantId: "p-haessal2",
      target: { kind: "inverter", inverter: 2 },
      type: "fault",
      minutes: 15,
    });
    expect(j).toMatchObject({
      targetName: "INV-02",
      type: "fault",
      status: "running",
      requestedBy: "김관리",
    });
    expect(
      await fails(
        injectSimulator({
          plantId: "p-haessal2",
          target: { kind: "inverter", inverter: 2 },
          type: "delay",
          minutes: 5,
        }),
      ),
    ).toMatchObject({ status: 409, code: "INJECTION_IN_PROGRESS" });
    at(10);
    const control = await getPlantControl("p-haessal2");
    expect(control.inverters[1].activeKw).toBe(0);
    expect(control.inverters[0].activeKw).toBeGreaterThan(0);
    const fault = (await plantAlarms("p-haessal2")).find(
      (a) => a.id === `sim-${j.id}`,
    );
    expect(fault).toMatchObject({
      type: "inverter_fault",
      level: "critical",
      message: "INV-02 인버터 고장",
    });
    at(30);
    expect((await getInjections("biz-gaon"))[0]).toMatchObject({
      id: j.id,
      status: "ended",
    });
  });

  it("RTU 지연: 끝나기 전에는 받지 못하고, 끝나면 밀린 데이터를 받는다. 중복은 로그에만", async () => {
    loginAs("admin");
    await injectSimulator({
      plantId: "p-haessal2",
      target: { kind: "rtu" },
      type: "delay",
      minutes: 20,
    });
    at(15);
    expect((await getPlantRealtime("p-haessal2")).comm.status).toBe("abnormal");
    expect((await getMlpeRealtime("p-haessal2")).measuredAt).toBe(
      new Date(2026, 11, 3, 11, 55).toISOString(),
    );
    at(25);
    expect((await getPlantRealtime("p-haessal2")).comm.status).toBe("normal");
    const logs = await getRtuLogs("rtu-p-haessal2", {
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(
      logs.items.find((l) => l.message === "지연 수신")!.responseMs,
    ).toBeGreaterThan(0);

    await injectSimulator({
      plantId: "p-haessal2",
      target: { kind: "rtu" },
      type: "duplicate",
      minutes: 10,
    });
    const before = await getPlantRealtime("p-haessal2");
    at(35);
    const dup = (
      await getRtuLogs("rtu-p-haessal2", {
        from: "2026-12-03",
        to: "2026-12-03",
        result: "duplicate",
      })
    ).items;
    expect(dup.length).toBeGreaterThan(0);
    expect(dup[0].message).toBe("중복 데이터 수신(RTU) · 저장 제외");
    expect((await getPlantRealtime("p-haessal2")).comm.status).toBe("normal");
    expect(before.comm.status).toBe("normal");
  });

  it("날씨를 비로 바꾸면 그 뒤 일사량과 날씨 표시가 바뀐다", async () => {
    loginAs("admin");
    const before = await getPlantRealtime("p-haessal1");
    expect((await setSimWeather("p-haessal1", "비")).weather).toBe("비");
    at(10);
    const after = await getPlantRealtime("p-haessal1");
    expect(after.weather?.condition).toBe("비");
    expect(after.currentOutputKw).toBeLessThan(before.currentOutputKw);
    expect(
      (await fails(setSimWeather("p-haessal1", "눈" as never))).status,
    ).toBe(400);
  });
});
