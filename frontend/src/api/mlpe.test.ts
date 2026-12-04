import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lowModules } from "@/domain/mlpe/rules";
import { loginAs } from "@/test/auth";
import {
  getMlpeHistory,
  getMlpeLayout,
  getMlpePlants,
  getMlpeRealtime,
  getMlpeTrend,
} from "./mlpe";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const sum = (xs: (number | null)[]) =>
  xs.reduce<number>((s, x) => s + (x ?? 0), 0);

describe("가짜 API: MLPE 발전소·구성", () => {
  it("MLPE가 있는 볼 수 있는 발전소만", async () => {
    loginAs("admin");
    expect((await getMlpePlants("biz-gaon")).map((p) => p.name)).toEqual([
      "햇살2발전소",
    ]);
    expect(await getMlpePlants("biz-narae")).toMatchObject([
      { name: "강변발전소", moduleCount: 48, zoneCount: 3 },
    ]);
    loginAs("customer");
    expect((await getMlpePlants("biz-narae")).map((p) => p.id)).toEqual([
      "p-gangbyeon",
    ]);
    await expect(getMlpeLayout("p-haessal2")).rejects.toMatchObject({
      status: 403,
    });
    loginAs("admin");
    await expect(getMlpeLayout("p-haessal1")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("구역·행열·스트링 배치", async () => {
    loginAs("operator");
    const a = await getMlpeLayout("p-haessal2");
    expect(a).toMatchObject({ ratedW: 550, stringCount: 6 });
    expect(a.zones).toEqual([
      { id: "z1", name: "A구역", rows: 3, cols: 8 },
      { id: "z2", name: "B구역", rows: 3, cols: 8 },
    ]);
    expect(a.modules).toHaveLength(48);
    expect(a.modules[8]).toEqual({
      id: "M09",
      no: 9,
      zoneId: "z1",
      row: 1,
      col: 0,
      stringNo: 2,
      order: 1,
    });
    expect(a.modules[24]).toMatchObject({
      id: "M25",
      zoneId: "z2",
      row: 0,
      col: 0,
      stringNo: 4,
    });
    loginAs("admin");
    const b = await getMlpeLayout("p-gangbyeon");
    expect(b.stringCount).toBe(5);
    const c = b.modules.filter((m) => m.zoneId === "z3");
    expect(c).toHaveLength(10);
    expect(c.some((m) => m.row === 1 && m.col >= 4)).toBe(false);
  });
});

describe("가짜 API: MLPE 실시간 (MLPE-004 ~ 007)", () => {
  it("마지막 계측 시각, 모듈 출력과 오늘 발전량, 그늘 모듈은 저발전", async () => {
    loginAs("admin");
    const [layout, rt] = await Promise.all([
      getMlpeLayout("p-haessal2"),
      getMlpeRealtime("p-haessal2"),
    ]);
    expect(rt.measuredAt).toBe(new Date(2026, 11, 3, 11, 55, 0).toISOString());
    expect(rt.modules).toHaveLength(48);
    expect(
      rt.modules.every((m) => m.powerW > 0 && m.powerW < 550 && m.todayKwh > 0),
    ).toBe(true);
    const zone = new Map(layout.modules.map((m) => [m.id, m.zoneId]));
    const low = lowModules(
      rt.modules.map((m) => ({
        id: m.id,
        zoneId: zone.get(m.id)!,
        value: m.powerW,
      })),
    );
    expect([...low]).toEqual(["M07", "M15", "M40"]);
  });

  it("상세 추이: 오늘 0시부터 5분 간격, 실발전량 합은 오늘 발전량, 발전량과 1.5% 안", async () => {
    loginAs("admin");
    const [rt, trend] = await Promise.all([
      getMlpeRealtime("p-haessal2"),
      getMlpeTrend("p-haessal2", "M03", "realtime"),
    ]);
    expect(trend.key).toBe("2026-12-03");
    expect(trend.points).toHaveLength(143);
    expect(trend.points[0].start).toBe(
      new Date(2026, 11, 3, 0, 0).toISOString(),
    );
    expect(trend.points.at(-1)!.start).toBe(
      new Date(2026, 11, 3, 11, 50).toISOString(),
    );
    const actual = sum(trend.points.map((p) => p.actualKwh));
    const energy = sum(trend.points.map((p) => p.energyKwh));
    expect(actual).toBeCloseTo(rt.modules[2].todayKwh, 6);
    expect(Math.abs(actual / energy - 1)).toBeLessThanOrEqual(0.015);
    const peak = Math.max(...trend.points.map((p) => p.maxW ?? 0));
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThan(550);
  });
});

describe("가짜 API: MLPE 이력 (MLPE-001 ~ 003)", () => {
  it("일간: 모듈 발전량은 시간별 추이의 합, 이후 시간은 null", async () => {
    loginAs("admin");
    const h = await getMlpeHistory("p-haessal2", "day", "2026-12-02");
    expect(h).toMatchObject({
      unit: "day",
      key: "2026-12-02",
      inProgress: false,
    });
    const t = await getMlpeTrend("p-haessal2", "M05", "day", "2026-12-02");
    expect(t.points).toHaveLength(24);
    expect(sum(t.points.map((p) => p.actualKwh))).toBeCloseTo(
      h.modules[4].energyKwh,
      6,
    );
    const today = await getMlpeTrend("p-haessal2", "M05", "day", "2026-12-03");
    expect(today.points[13].actualKwh).toBeNull();
    expect(today.points[10].actualKwh).not.toBeNull();
  });

  it("월간·년간 합이 맞고 진행 중 표시", async () => {
    loginAs("admin");
    const m = await getMlpeHistory("p-gangbyeon", "month", "2026-11");
    const t = await getMlpeTrend("p-gangbyeon", "M01", "month", "2026-11");
    expect(t.points).toHaveLength(30);
    expect(sum(t.points.map((p) => p.actualKwh))).toBeCloseTo(
      m.modules[0].energyKwh,
      6,
    );
    const y = await getMlpeHistory("p-gangbyeon", "year", "2026");
    expect(y.inProgress).toBe(true);
    const ty = await getMlpeTrend("p-gangbyeon", "M01", "year", "2026");
    expect(ty.points).toHaveLength(12);
    expect(ty.points[11].actualKwh).not.toBeNull();
  });

  it("미래·설치 전·없는 모듈은 오류", async () => {
    loginAs("admin");
    await expect(
      getMlpeHistory("p-haessal2", "day", "2026-12-04"),
    ).rejects.toMatchObject({ code: "FUTURE_PERIOD" });
    await expect(
      getMlpeHistory("p-haessal2", "year", "2001"),
    ).rejects.toMatchObject({ code: "BEFORE_INSTALL" });
    await expect(
      getMlpeTrend("p-haessal2", "M99", "realtime"),
    ).rejects.toMatchObject({ status: 404 });
  });
});
