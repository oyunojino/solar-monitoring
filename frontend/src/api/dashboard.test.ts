import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { getRecentAlarms, getUnreadAlarmCount } from "./alarms";
import { getDashboardPlants } from "./dashboard";

const names = async (businessId: string) =>
  (await getDashboardPlants(businessId)).plants.map((p) => p.name).sort();

describe("가짜 API: 발전소 조회 범위 (AUTH-002)", () => {
  it("관리자는 사업자의 모든 발전소를 본다", async () => {
    loginAs("admin");
    expect(await names("biz-gaon")).toHaveLength(7);
    expect(await names("biz-narae")).toHaveLength(3);
  });

  it("운영자는 담당 발전소만 본다", async () => {
    loginAs("operator");
    expect(await names("biz-gaon")).toEqual(
      ["햇살1발전소", "햇살2발전소", "들녘발전소", "바람골발전소"].sort(),
    );
  });

  it("고객은 본인 발전소만 보고, 다른 사업자는 거절된다", async () => {
    loginAs("customer");
    expect(await names("biz-narae")).toEqual(
      ["강변발전소", "나래1발전소"].sort(),
    );
    await expect(getDashboardPlants("biz-gaon")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("알람도 볼 수 있는 발전소 것만 센다", async () => {
    loginAs("customer");
    const alarms = await getRecentAlarms("biz-narae");
    expect(alarms.map((a) => a.plantName)).toEqual(["강변발전소"]);
    expect(await getUnreadAlarmCount("biz-narae")).toEqual({
      total: 1,
      critical: 0,
      warning: 1,
      info: 0,
    });
  });
});

describe("가짜 API: 발전소 현황 값", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
    loginAs("admin");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("통신 비정상 발전소는 출력과 발전량이 없다", async () => {
    const { plants } = await getDashboardPlants("biz-gaon");
    const old = plants.find((p) => p.commStatus === "abnormal")!;
    expect(old.name).toBe("솔마루발전소");
    expect(old.currentOutputKw).toBeNull();
    expect(old.todayEnergyKwh).toBeNull();
  });

  it("정전 발전소는 출력이 0이고, 해제되지 않은 알람 등급을 함께 준다", async () => {
    const { plants } = await getDashboardPlants("biz-gaon");
    const outage = plants.find((p) => p.name === "바람골발전소")!;
    expect(outage.currentOutputKw).toBe(0);
    expect(outage.todayEnergyKwh).toBeGreaterThan(0);
    expect(outage.activeAlarmLevels).toEqual(["critical"]);
    // 해제된 알람(노을 인버터 고장)은 상태에 반영하지 않는다
    expect(
      plants.find((p) => p.name === "노을발전소")!.activeAlarmLevels,
    ).toEqual([]);
  });

  it("미확인 알람을 최신순으로 준다", async () => {
    const alarms = await getRecentAlarms("biz-gaon");
    expect(alarms.map((a) => a.plantName)).toEqual([
      "바람골발전소",
      "햇살1발전소",
      "들녘발전소",
    ]);
    expect(alarms.every((a) => !a.acknowledged)).toBe(true);
  });

  it("밤에는 출력이 0이다", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 23, 0, 0));
    const { plants } = await getDashboardPlants("biz-gaon");
    expect(plants.every((p) => (p.currentOutputKw ?? 0) === 0)).toBe(true);
  });
});
