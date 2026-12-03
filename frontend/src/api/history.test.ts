import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { getPlantHistory, getPlantRealtime, getPlants } from "./plants";

const NOW = new Date(2026, 11, 3, 12, 0, 0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  loginAs("admin");
});
afterEach(() => {
  vi.useRealTimers();
});

const sum = (values: readonly (number | null)[]) =>
  values.reduce<number>((s, v) => s + (v ?? 0), 0);

describe("가짜 API: 발전소 기간 조회", () => {
  it("발전소 목록에 설치일이 있다", async () => {
    const list = await getPlants("biz-gaon");
    expect(list.find((p) => p.id === "p-haessal1")!.installedOn).toBe(
      "2022-04-15",
    );
  });

  it("오늘 일간은 실시간 화면과 같은 값이다", async () => {
    const [h, rt] = await Promise.all([
      getPlantHistory("p-haessal1", "day", "2026-12-03"),
      getPlantRealtime("p-haessal1"),
    ]);
    expect(h.inProgress).toBe(true);
    expect(h.totalEnergyKwh).toBeCloseTo(rt.todayEnergyKwh, 6);
    expect(h.maxOutput.kw).toBeCloseTo(rt.maxOutput.kw, 6);
    expect(h.series).toHaveLength(24);
    h.series.forEach((b, i) =>
      expect(b.energyKwh ?? 0).toBeCloseTo(
        i <= 12 ? rt.hourlyEnergyKwh[i] : 0,
        6,
      ),
    );
    expect(h.series[12].inProgress).toBe(true);
    expect(h.series[13].energyKwh).toBeNull();
    expect(h.cumulativeEnergyKwh).toBeCloseTo(
      sum(rt.inverters.map((i) => i.cumulativeEnergyKwh)),
      3,
    );
    expect(h.dailyAverage).toBeNull();
    // 전일 같은 시각까지와 비교
    expect(new Date(h.comparison.until)).toEqual(
      new Date(2026, 11, 2, 12, 0, 0),
    );
    expect(h.comparison.previousEnergyKwh).toBeGreaterThan(0);
  });

  it("월간: 일별 합이 총 발전량, 일 평균은 전일까지, 이후 날짜는 비어 있다", async () => {
    const h = await getPlantHistory("p-haessal1", "month", "2026-12");
    expect(h.series).toHaveLength(31);
    expect(h.series[2].inProgress).toBe(true);
    expect(h.series[3].energyKwh).toBeNull();
    expect(sum(h.series.map((b) => b.energyKwh))).toBeCloseTo(
      h.totalEnergyKwh,
      6,
    );
    const [d1, d2] = h.series.map((b) => b.energyKwh!);
    expect(h.dailyAverage).toEqual({
      energyKwh: expect.closeTo((d1 + d2) / 2, 6),
      days: 2,
    });
  });

  it("지난 월은 일간 조회의 합과 같고 누적발전량은 월말 기준", async () => {
    const m = await getPlantHistory("p-haessal2", "month", "2026-11");
    const d30 = await getPlantHistory("p-haessal2", "day", "2026-11-30");
    const d1 = await getPlantHistory("p-haessal2", "day", "2026-12-01");
    expect(m.inProgress).toBe(false);
    expect(m.series[29].energyKwh).toBeCloseTo(d30.totalEnergyKwh, 6);
    expect(m.dailyAverage!.days).toBe(30);
    expect(m.cumulativeEnergyKwh).toBeCloseTo(d30.cumulativeEnergyKwh, 6);
    expect(d1.cumulativeEnergyKwh - d30.cumulativeEnergyKwh).toBeCloseTo(
      d1.totalEnergyKwh,
      6,
    );
    expect(new Date(m.peak.start!).getMonth()).toBe(10);
    expect(m.peak.energyKwh).toBe(
      Math.max(...m.series.map((b) => b.energyKwh!)),
    );
  });

  it("년간: 월별 합, 최대 월, 전년 같은 기간 비교, 가동률", async () => {
    const started = performance.now();
    const h = await getPlantHistory("p-haessal1", "year", "2026");
    expect(performance.now() - started).toBeLessThan(2000);
    expect(h.series).toHaveLength(12);
    expect(h.series[11].inProgress).toBe(true);
    expect(sum(h.series.map((b) => b.energyKwh))).toBeCloseTo(
      h.totalEnergyKwh,
      4,
    );
    expect(new Date(h.peak.start!).getMonth()).toBeGreaterThanOrEqual(3);
    expect(new Date(h.peak.start!).getMonth()).toBeLessThanOrEqual(6);
    expect(h.comparison.changePercent).not.toBeNull();
    expect(h.dailyAverage!.days).toBe(336);

    const inv = (name: string) => h.inverters.find((i) => i.name === name)!;
    expect(inv("INV-01").availabilityPercent).toBeGreaterThan(97);
    expect(inv("INV-04").availabilityPercent).toBeLessThan(96);
    expect(inv("INV-04").energyKwh).toBeLessThan(inv("INV-01").energyKwh);
    expect(sum(h.inverters.map((i) => i.energyKwh))).toBeCloseTo(
      h.totalEnergyKwh,
      4,
    );
  });

  it("설치한 해: 설치 전 달은 비어 있고, 전년 비교는 하지 않는다", async () => {
    const h = await getPlantHistory("p-saebyeok", "year", "2025");
    expect(h.series[5].energyKwh).toBeNull();
    expect(h.series[6].energyKwh).toBeGreaterThan(0);
    expect(h.comparison.previousEnergyKwh).toBeNull();
    expect(h.comparison.changePercent).toBeNull();
    expect(h.dailyAverage!.days).toBe(184);
  });

  it("통신 두절 인버터는 그 구간을 가동률에서 뺀다", async () => {
    const h = await getPlantHistory("p-deulnyeok", "day", "2026-12-03");
    const inv3 = h.inverters.find((i) => i.name === "INV-03")!;
    expect(inv3.availabilityPercent).not.toBeNull();
    expect(inv3.energyKwh).toBeLessThan(
      h.inverters.find((i) => i.name === "INV-01")!.energyKwh,
    );
  });

  it("정전 구간은 운전하지 않은 시간으로 센다", async () => {
    const h = await getPlantHistory("p-baramgol", "day", "2026-12-03");
    expect(h.inverters.every((i) => i.availabilityPercent! < 99)).toBe(true);
  });

  it("조회할 수 없는 기간과 권한", async () => {
    await expect(
      getPlantHistory("p-haessal1", "day", "2026-12-04"),
    ).rejects.toMatchObject({
      status: 400,
      code: "FUTURE_PERIOD",
    });
    await expect(
      getPlantHistory("p-saebyeok", "year", "2024"),
    ).rejects.toMatchObject({
      code: "BEFORE_INSTALL",
    });
    await expect(
      getPlantHistory("p-haessal1", "month", "2026-13"),
    ).rejects.toMatchObject({
      code: "INVALID_PERIOD",
    });
    loginAs("customer");
    await expect(
      getPlantHistory("p-haessal1", "day", "2026-12-03"),
    ).rejects.toMatchObject({ status: 403 });
  });
});
