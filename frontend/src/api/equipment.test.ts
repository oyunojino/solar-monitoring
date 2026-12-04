import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { getPoints, getRtuLogs, getRtus } from "./equipment";
import { getPlantRealtime } from "./plants";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("가짜 API: 설비 포인트 (PNT-001)", () => {
  it("인버터마다 11개와 일사량계, 값은 실시간 모니터링과 같다", async () => {
    loginAs("operator");
    const res = await getPoints({ plantId: "p-haessal1" });
    expect(res.devices.map((d) => d.name)).toEqual([
      ...Array.from(
        { length: 10 },
        (_, k) => `INV-${String(k + 1).padStart(2, "0")}`,
      ),
      "일사량계",
    ]);
    expect(res.points).toHaveLength(10 * 11 + 1);
    const rt = await getPlantRealtime("p-haessal1");
    const inv1 = res.points.filter((p) => p.deviceId === "p-haessal1-inv1");
    const v = (k: string) => inv1.find((p) => p.key === k)!.value!;
    expect(v("active_power")).toBeCloseTo(rt.inverters[0].outputKw!);
    expect((v("voltage_r") + v("voltage_s") + v("voltage_t")) / 3).toBeCloseTo(
      rt.inverters[0].voltageV!,
    );
    expect(v("temperature")).toBeCloseTo(rt.inverters[0].temperatureC!);
    expect(v("dc_voltage")).toBeGreaterThan(600);
    expect(inv1[0]).toMatchObject({
      unit: "kW",
      status: "normal",
      receivedAt: rt.inverters[0].lastReceivedAt,
    });
    expect(res.points.at(-1)).toMatchObject({
      name: "경사면 일사량",
      unit: "W/m²",
      value: rt.irradianceWm2,
    });
  });

  it("필터: 설비·상태·포인트명. OLD 값은 null", async () => {
    loginAs("admin");
    const old = await getPoints({ plantId: "p-deulnyeok", status: "old" });
    expect(new Set(old.points.map((p) => p.deviceName))).toEqual(
      new Set(["INV-03"]),
    );
    expect(
      old.points.every((p) => p.value === null && p.receivedAt !== null),
    ).toBe(true);
    expect(old.devices).toHaveLength(11);
    const dc = await getPoints({
      plantId: "p-deulnyeok",
      deviceId: "p-deulnyeok-inv1",
      q: "dc",
    });
    expect(dc.points.map((p) => p.name)).toEqual(["DC 전압", "DC 전류"]);
  });

  it("발전소 통신이 끊기면 일사량계까지 모두 OLD", async () => {
    loginAs("admin");
    const res = await getPoints({ plantId: "p-solmaru" });
    expect(res.points.every((p) => p.status === "old")).toBe(true);
  });

  it("고객은 볼 수 없다", async () => {
    loginAs("customer");
    await expect(getPoints({ plantId: "p-narae1" })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("가짜 API: RTU (RTU-001, RTU-002)", () => {
  it("발전소마다 RTU 1대, 통신상태는 발전소 통신상태와 같다", async () => {
    loginAs("admin");
    const list = await getRtus("biz-gaon");
    expect(
      list.map((r) => `${r.name} ${r.plantName} ${r.deviceCount}`),
    ).toEqual([
      "RTU-001 햇살1발전소 11",
      "RTU-002 햇살2발전소 6",
      "RTU-003 들녘발전소 11",
      "RTU-004 바람골발전소 7",
      "RTU-005 노을발전소 9",
      "RTU-006 솔마루발전소 4",
      "RTU-007 새벽발전소 6",
    ]);
    for (const r of list) {
      const rt = await getPlantRealtime(r.plantId);
      expect(r.commStatus).toBe(rt.comm.status);
    }
    const solmaru = list.find((r) => r.plantId === "p-solmaru")!;
    expect(solmaru.commStatus).toBe("abnormal");
    expect(solmaru.lastReceivedAt).toBe(
      new Date(2026, 11, 3, 9, 55, 12).toISOString(),
    );
  });

  it("로그: 기본 오늘, 최신순 20건, 성공은 응답시간, 끊긴 구간은 응답 없음", async () => {
    loginAs("admin");
    const ok = await getRtuLogs("rtu-p-haessal1", {
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(ok.items).toHaveLength(20);
    expect(ok.total).toBeGreaterThanOrEqual(144);
    expect(ok.items[0]).toMatchObject({
      at: new Date(2026, 11, 3, 11, 55, 12).toISOString(),
      result: "success",
      message: "정상 수신",
    });
    expect(ok.items[0].responseMs).toBeGreaterThanOrEqual(120);
    expect(ok.items[0].responseMs).toBeLessThanOrEqual(300);
    const lost = await getRtuLogs("rtu-p-solmaru", {
      from: "2026-12-03",
      to: "2026-12-03",
      result: "failure",
    });
    expect(lost.total).toBeGreaterThanOrEqual(24);
    expect(lost.items[0]).toMatchObject({
      result: "failure",
      responseMs: null,
      message: "응답 없음",
    });
  });

  it("가끔 재시도 실패가 있고, 기간은 보관 90일 안으로 맞춘다", async () => {
    loginAs("admin");
    const res = await getRtuLogs("rtu-p-haessal1", {
      from: "2026-01-01",
      to: "2026-12-31",
      result: "failure",
    });
    expect(res).toMatchObject({ from: "2026-09-05", to: "2026-12-03" });
    expect(res.total).toBeGreaterThan(0);
    expect(res.items.every((l) => l.message === "응답 시간초과(재시도)")).toBe(
      true,
    );
  });

  it("고객은 볼 수 없다", async () => {
    loginAs("customer");
    await expect(getRtus("biz-narae")).rejects.toMatchObject({ status: 403 });
    await expect(
      getRtuLogs("rtu-p-narae1", { from: "2026-12-03", to: "2026-12-03" }),
    ).rejects.toMatchObject({
      status: 403,
    });
  });
});
