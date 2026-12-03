import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { getDashboardPlants } from "./dashboard";
import { getPlantRealtime, getPlants } from "./plants";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("가짜 API: 발전소 선택 목록 (MON-004)", () => {
  it("볼 수 있는 발전소를 이름순으로 준다", async () => {
    loginAs("operator");
    expect((await getPlants("biz-gaon")).map((p) => p.name)).toEqual([
      "들녘발전소",
      "바람골발전소",
      "햇살1발전소",
      "햇살2발전소",
    ]);
  });

  it("담당이 아닌 발전소의 실시간 현황은 거절하고, 없는 발전소는 404", async () => {
    loginAs("operator");
    await expect(getPlantRealtime("p-noeul")).rejects.toMatchObject({
      status: 403,
    });
    await expect(getPlantRealtime("p-none")).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("가짜 API: 실시간 현황", () => {
  beforeEach(() => {
    loginAs("admin");
  });

  it("정상 발전소: 계통 정상, 통신 정상, 운영중, 인버터 발전 저하 1대", async () => {
    const rt = await getPlantRealtime("p-haessal1");
    expect(rt.grid.status).toBe("normal");
    expect(rt.comm.status).toBe("normal");
    expect(rt.operation.status).toBe("running");
    expect(rt.inverters).toHaveLength(10);
    expect(rt.inverters.find((i) => i.name === "INV-04")!.status).toBe(
      "low_generation",
    );
    expect(rt.inverters.filter((i) => i.status === "ok")).toHaveLength(9);
    expect(rt.maxOutput.at).not.toBeNull();
    expect(rt.hourlyEnergyKwh).toHaveLength(24);
    expect(rt.hourlyEnergyKwh.slice(0, 6).every((v) => v === 0)).toBe(true);
    expect(rt.hourlyEnergyKwh[11]).toBeGreaterThan(0);
    expect(rt.updatedAt).not.toBeNull();
  });

  it("인버터 통신 두절: 그 인버터만 OLD이고 계측값이 없다", async () => {
    const rt = await getPlantRealtime("p-deulnyeok");
    const inv = rt.inverters.find((i) => i.name === "INV-03")!;
    expect(inv.status).toBe("old");
    expect(inv.outputKw).toBeNull();
    expect(new Date(inv.lastReceivedAt!).getTime()).toBeLessThan(
      new Date(2026, 11, 3, 11, 0).getTime(),
    );
    expect(rt.comm.status).toBe("normal");
  });

  it("정전: 계통 정전, 출력 0, 정지", async () => {
    const rt = await getPlantRealtime("p-baramgol");
    expect(rt.grid.status).toBe("outage");
    expect(rt.currentOutputKw).toBe(0);
    expect(rt.operation.status).toBe("stopped");
    expect(rt.todayEnergyKwh).toBeGreaterThan(0);
  });

  it("발전소 통신 비정상: OLD, 전압·전류·일사량 없음", async () => {
    const rt = await getPlantRealtime("p-solmaru");
    expect(rt.comm.status).toBe("abnormal");
    expect(rt.operation.status).toBe("old");
    expect(rt.grid.status).toBeNull();
    expect(rt.voltageV).toBeNull();
    expect(rt.currentA).toBeNull();
    expect(rt.irradianceWm2).toBeNull();
    expect(rt.inverters.every((i) => i.status === "old")).toBe(true);
  });

  it("상전압 발전소는 220V 기준으로 판정한다", async () => {
    const rt = await getPlantRealtime("p-narae1");
    expect(rt.plant.voltageType).toBe("phase");
    expect(rt.voltageV).toBeGreaterThan(207);
    expect(rt.voltageV).toBeLessThan(233);
    expect(rt.grid.status).toBe("normal");
  });

  it("대시보드와 같은 값을 쓴다", async () => {
    const rt = await getPlantRealtime("p-haessal2");
    const snap = (await getDashboardPlants("biz-gaon")).plants.find(
      (p) => p.id === "p-haessal2",
    )!;
    expect(snap.currentOutputKw).toBeCloseTo(rt.currentOutputKw, 10);
    expect(snap.todayEnergyKwh).toBeCloseTo(rt.todayEnergyKwh, 10);
  });

  it("밤에는 모든 발전소가 정지(DC 전류 0.5A 이하)", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 22, 0, 0));
    const rt = await getPlantRealtime("p-haessal2");
    expect(rt.operation.status).toBe("stopped");
    expect(rt.inverters.every((i) => i.status === "stopped")).toBe(true);
  });
});
