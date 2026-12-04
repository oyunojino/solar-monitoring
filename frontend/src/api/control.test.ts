import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { loginAs } from "@/test/auth";
import {
  getControlRequest,
  getControls,
  getPlantControl,
  requestControl,
} from "./controls";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
const at = (sec: number) =>
  vi.setSystemTime(new Date(NOW.getTime() + sec * 1000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  controlOutcomeSettings.force = "success";
  controlOutcomeSettings.delayMs = [3000, 3000];
});
afterEach(() => {
  vi.useRealTimers();
  controlOutcomeSettings.force = null;
  controlOutcomeSettings.delayMs = [2000, 4000];
});

describe("가짜 API: 발전소 제어 화면 (CTL-003 ~ 005, 007)", () => {
  it("인버터별 통신상태, 유효·무효전력, 역률, 최근 1시간 추이(5분 13점)", async () => {
    loginAs("admin");
    const control = await getPlantControl("p-haessal1");
    expect(control.plant.name).toBe("햇살1발전소");
    expect(control.weather).not.toBeNull();
    expect(control.inverters).toHaveLength(10);
    const inv = control.inverters[0];
    expect(inv.ratedKw).toBeCloseTo(99.8, 1);
    expect(inv.activeKw).toBeGreaterThan(0);
    expect(inv.powerFactor).toBeCloseTo(0.999, 3);
    expect(inv.reactiveKvar! / inv.activeKw!).toBeCloseTo(
      Math.tan(Math.acos(0.999)),
      4,
    );
    expect(inv.pending).toBeNull();
    expect(inv.trend).toHaveLength(13);
    expect(inv.trend.at(-1)!.activeKw).toBeCloseTo(inv.activeKw!, 6);
  });

  it("통신 두절 인버터는 계측값 없음, 추이 없음", async () => {
    loginAs("admin");
    const control = await getPlantControl("p-deulnyeok");
    const old = control.inverters.find((i) => i.name === "INV-03")!;
    expect(old.commStatus).toBe("abnormal");
    expect([
      old.activeKw,
      old.reactiveKvar,
      old.powerFactor,
      old.trend.length,
    ]).toEqual([null, null, null, 0]);
  });

  it("고객은 볼 수 없다", async () => {
    loginAs("customer");
    await expect(getPlantControl("p-narae1")).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("가짜 API: 인버터 제어 (CTL-006)", () => {
  it("요청 → 전송 → 성공, 결과는 제어 이력에 남는다", async () => {
    loginAs("operator");
    const req = await requestControl({
      inverterId: "p-haessal1-inv2",
      item: "active_power",
      setting: { kind: "percent", value: 50 },
    });
    expect(req).toMatchObject({
      status: "requested",
      inverterName: "INV-02",
      finishedAt: null,
    });
    const pending = await getPlantControl("p-haessal1");
    expect(pending.inverters[1].pending?.id).toBe(req.id);

    at(1.5);
    expect((await getControlRequest(req.id)).status).toBe("sending");
    at(3);
    const done = await getControlRequest(req.id);
    expect(done.status).toBe("success");
    expect(done.finishedAt).toBe(new Date(NOW.getTime() + 3000).toISOString());

    const list = await getControls({
      businessId: "biz-gaon",
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(list.items[0]).toMatchObject({
      id: req.id,
      requester: { name: "이운영" },
      item: "active_power",
      setting: { kind: "percent", value: 50 },
      result: "success",
    });
  });

  it("성공한 유효전력 제한은 이후 출력 상한이 된다", async () => {
    loginAs("admin");
    await requestControl({
      inverterId: "p-haessal1-inv1",
      item: "active_power",
      setting: { kind: "percent", value: 10 },
    });
    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000));
    const inv = (await getPlantControl("p-haessal1")).inverters[0];
    expect(inv.activeKw!).toBeLessThanOrEqual(inv.ratedKw * 0.1 + 1e-9);
    expect(inv.trend.at(-1)!.activeKw).toBeLessThanOrEqual(
      inv.ratedKw * 0.1 + 1e-9,
    );
    expect(inv.trend[0].activeKw).toBeGreaterThan(inv.ratedKw * 0.1);
  });

  it("성공한 역률 설정은 무효전력을 바꾼다(진상은 음수)", async () => {
    loginAs("admin");
    await requestControl({
      inverterId: "p-haessal1-inv3",
      item: "power_factor",
      setting: { kind: "power_factor", mode: "leading", value: 0.95 },
    });
    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000));
    const inv = (await getPlantControl("p-haessal1")).inverters[2];
    expect(inv.powerFactor).toBeCloseTo(0.95, 6);
    expect(inv.reactiveKvar).toBeLessThan(0);
  });

  it("처리 중이면 409, 시간초과는 30초 뒤", async () => {
    loginAs("admin");
    controlOutcomeSettings.force = "timeout";
    const body = {
      inverterId: "p-haessal1-inv4",
      item: "active_power",
      setting: { kind: "mppt" },
    } as const;
    const req = await requestControl(body);
    at(29);
    await expect(requestControl(body)).rejects.toMatchObject({
      status: 409,
      code: "CONTROL_PENDING",
    });
    expect((await getControlRequest(req.id)).status).toBe("sending");
    at(30);
    expect((await getControlRequest(req.id)).status).toBe("timeout");
    await expect(requestControl(body)).resolves.toMatchObject({
      status: "requested",
    });
  });

  it("OLD 인버터 409, 범위 밖 400, 고객 403, 다른 사람의 요청은 404", async () => {
    loginAs("admin");
    await expect(
      requestControl({
        inverterId: "p-deulnyeok-inv3",
        item: "active_power",
        setting: { kind: "mppt" },
      }),
    ).rejects.toMatchObject({ status: 409, code: "INVERTER_OLD" });
    await expect(
      requestControl({
        inverterId: "p-haessal1-inv5",
        item: "reactive_power",
        setting: { kind: "kvar", value: 999 },
      }),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_SETTING" });
    await expect(
      requestControl({
        inverterId: "p-haessal1-inv5",
        item: "power_factor",
        setting: { kind: "kvar", value: 1 },
      }),
    ).rejects.toMatchObject({ status: 400 });
    const mine = await requestControl({
      inverterId: "p-haessal1-inv5",
      item: "power_factor",
      setting: { kind: "power_factor", mode: "lagging", value: 0.9 },
    });
    loginAs("operator");
    await expect(getControlRequest(mine.id)).rejects.toMatchObject({
      status: 404,
    });
    loginAs("customer");
    await expect(
      requestControl({
        inverterId: "p-narae1-inv1",
        item: "active_power",
        setting: { kind: "mppt" },
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
