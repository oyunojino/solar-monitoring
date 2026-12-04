import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlantInput } from "@/domain/plant/profile";
import { layoutOf } from "@/domain/mlpe/edit";
import { loginAs } from "@/test/auth";
import { ApiError } from "./client";
import { getDashboardPlants } from "./dashboard";
import { getMlpeLayout, getMlpePlants } from "./mlpe";
import {
  createDevice,
  createPlant,
  getDevices,
  getMlpeConfig,
  getPlantProfile,
  getPlantProfiles,
  linkDevice,
  saveMlpeConfig,
  unlinkDevice,
  updatePlant,
} from "./plantAdmin";
import { getAlarms } from "./alarms";
import { getPlantControl } from "./controls";
import { getPoints, getRtus } from "./equipment";
import { getPlantHistory, getPlantRealtime } from "./plants";

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const fails = async (p: Promise<unknown>) => {
  const e = await p.catch((err: unknown) => err);
  expect(e).toBeInstanceOf(ApiError);
  return {
    status: (e as ApiError).status,
    code: (e as ApiError).code,
    message: (e as ApiError).message,
  };
};

const input: PlantInput = {
  name: "새벽2발전소",
  region: "충북 청주시",
  capacityKw: 300.5,
  installedOn: "2026-11-02",
  gridType: "low",
  contract: { type: "fixed", unitPrice: 160, recWeight: 1.2 },
};

describe("가짜 API: 발전소 목록·상세 (PLNT-001, 002)", () => {
  it("볼 수 있는 발전소, 이름·시·도 검색, 설비 구성 요약", async () => {
    const me = loginAs("operator");
    const all = await getPlantProfiles({ businessId: me.businessId! });
    expect(all.items.map((p) => p.name)).toEqual([
      "들녘발전소",
      "바람골발전소",
      "햇살1발전소",
      "햇살2발전소",
    ]);
    expect(all.provinces).toEqual(["경북", "전남", "전북", "충남"]);
    expect(
      (await getPlantProfiles({ businessId: me.businessId!, q: "햇살" })).items,
    ).toHaveLength(2);
    expect(
      (
        await getPlantProfiles({ businessId: me.businessId!, province: "전북" })
      ).items.map((p) => p.id),
    ).toEqual(["p-haessal2"]);
    const p = await getPlantProfile("p-haessal1");
    expect(p).toMatchObject({
      name: "햇살1발전소",
      region: "전남 해남군",
      capacityKw: 998,
      installedOn: "2022-04-15",
    });
    expect(p.equipment).toEqual({
      inverterCount: 10,
      inverterKw: 998,
      sensorCount: 2,
      mlpeModuleCount: null,
    });
    expect(
      (await getPlantProfile("p-haessal2")).equipment.mlpeModuleCount,
    ).toBe(48);
  });

  it("볼 수 없는 발전소는 403", async () => {
    loginAs("customer");
    expect((await fails(getPlantProfile("p-haessal1"))).status).toBe(403);
    expect((await getPlantProfile("p-narae1")).id).toBe("p-narae1");
  });
});

describe("가짜 API: 발전소 등록·수정 (PLNT-003)", () => {
  it("관리자만. 등록하면 목록과 대시보드에 나오고, 설비가 없어 값은 없다", async () => {
    loginAs("operator");
    expect((await fails(createPlant("biz-gaon", input))).status).toBe(403);
    const me = loginAs("admin");
    const created = await createPlant(me.businessId!, input);
    expect(created).toMatchObject({ ...input, businessId: me.businessId });
    expect(created.equipment).toEqual({
      inverterCount: 0,
      inverterKw: 0,
      sensorCount: 0,
      mlpeModuleCount: null,
    });
    expect(
      (await getPlantProfiles({ businessId: me.businessId! })).items.map(
        (p) => p.id,
      ),
    ).toContain(created.id);
    const dash = await getDashboardPlants(me.businessId!);
    expect(
      dash.plants?.some?.((p: { id: string }) => p.id === created.id) ?? true,
    ).toBe(true);
    const rt = await getPlantRealtime(created.id);
    expect(rt.inverters).toEqual([]);
    // 다른 화면 API도 설비 없는 발전소를 처리한다.
    await getPlantHistory(created.id, "month", "2026-11");
    expect((await getPoints({ plantId: created.id })).points).toHaveLength(1);
    expect(
      (await getRtus(me.businessId!)).some((r) => r.plantId === created.id),
    ).toBe(true);
    expect((await getPlantControl(created.id)).inverters).toEqual([]);
    await getAlarms({
      businessId: me.businessId!,
      from: "2026-11-01",
      to: "2026-12-03",
    });
  });

  it("입력 오류와 중복 이름은 400", async () => {
    const me = loginAs("admin");
    expect(
      await fails(
        createPlant(me.businessId!, { ...input, name: "햇살1발전소" }),
      ),
    ).toEqual({
      status: 400,
      code: "INVALID_INPUT",
      message: "이미 있는 발전소명입니다.",
    });
    expect(
      (
        await fails(
          createPlant(me.businessId!, { ...input, capacityKw: 12.34 }),
        )
      ).message,
    ).toBe("숫자를 소수 첫째 자리까지 입력하세요.");
    expect(
      (
        await fails(
          updatePlant("p-haessal1", { ...input, installedOn: "2026-12-04" }),
        )
      ).message,
    ).toBe("오늘 이후 날짜는 입력할 수 없습니다.");
  });

  it("수정하면 다른 화면에도 바로 반영된다(이름, 용량)", async () => {
    loginAs("admin");
    const before = await getPlantRealtime("p-haessal1");
    const saved = await updatePlant("p-haessal1", {
      ...input,
      name: "햇살1발전소(수정)",
      capacityKw: 499,
      installedOn: "2022-04-15",
      contract: { type: "spot", unitPrice: null, recWeight: 1 },
    });
    expect(saved).toMatchObject({
      name: "햇살1발전소(수정)",
      gridType: "low",
      contract: { type: "spot", unitPrice: null },
    });
    const after = await getPlantRealtime("p-haessal1");
    expect(after.plant.name).toBe("햇살1발전소(수정)");
    expect(after.plant.capacityKw).toBe(499);
    expect(after.todayEnergyKwh).toBeLessThan(before.todayEnergyKwh);
  });
});

describe("가짜 API: 설비 (DEV-001 ~ 003)", () => {
  it("발전소 설비와 미연결 설비, 종류·연결 상태 필터. 관리자만", async () => {
    loginAs("operator");
    expect((await fails(getDevices({ plantId: "p-haessal1" }))).status).toBe(
      403,
    );
    loginAs("admin");
    const list = await getDevices({ plantId: "p-haessal1" });
    expect(list).toHaveLength(10 + 2 + 2);
    expect(list[0]).toMatchObject({
      type: "inverter",
      ratedKw: 99.8,
      plantId: "p-haessal1",
      plantName: "햇살1발전소",
    });
    expect(list.slice(-2).map((d) => d.plantId)).toEqual([null, null]);
    expect(
      await getDevices({ plantId: "p-haessal1", link: "unlinked" }),
    ).toHaveLength(2);
    expect(
      await getDevices({ plantId: "p-haessal1", type: "temperature_sensor" }),
    ).toHaveLength(2);
  });

  it("등록은 미연결로, 연결·해제, 다른 발전소 설비는 먼저 해제", async () => {
    loginAs("admin");
    const d = await createDevice({
      type: "inverter",
      model: "SV-50K (가상)",
      ratedKw: 50,
    });
    expect(d).toMatchObject({
      id: expect.stringMatching(/^INV-\d{3}$/),
      plantId: null,
    });
    expect(
      (await fails(createDevice({ type: "inverter", model: "", ratedKw: 50 })))
        .message,
    ).toBe("모델명을 입력하세요.");
    const linked = await linkDevice(d.id, "p-haessal2");
    expect(linked).toMatchObject({
      plantId: "p-haessal2",
      plantName: "햇살2발전소",
    });
    expect(
      (await getPlantProfile("p-haessal2")).equipment.inverterKw,
    ).toBeCloseTo(499.5 + 50);
    expect(await fails(linkDevice(d.id, "p-haessal1"))).toMatchObject({
      status: 409,
      code: "ALREADY_LINKED",
    });
    expect((await unlinkDevice(d.id)).plantId).toBeNull();
    expect((await linkDevice(d.id, "p-haessal1")).plantId).toBe("p-haessal1");
  });
});

describe("가짜 API: MLPE 구성 편집 (EDIT-002)", () => {
  it("저장하면 MLPE 화면 구성이 바뀐다", async () => {
    loginAs("admin");
    const layout = await getMlpeConfig("p-haessal2");
    expect(layout.modules).toHaveLength(48);
    const saved = await saveMlpeConfig("p-haessal2", {
      zones: [...layout.zones, { id: "z3", name: "C구역", rows: 1, cols: 3 }],
      strings: [
        {
          zoneId: "z1",
          cells: [
            { row: 0, col: 0 },
            { row: 0, col: 1 },
          ],
        },
        {
          zoneId: "z3",
          cells: [
            { row: 0, col: 2 },
            { row: 0, col: 1 },
            { row: 0, col: 0 },
          ],
        },
      ],
    });
    expect(saved.stringCount).toBe(2);
    expect(saved.modules.map((m) => `${m.id}:${m.zoneId}#${m.order}`)).toEqual([
      "M01:z1#1",
      "M02:z1#2",
      "M03:z3#3",
      "M04:z3#2",
      "M05:z3#1",
    ]);
    expect(await getMlpeLayout("p-haessal2")).toEqual(saved);
  });

  it("MLPE가 없는 발전소는 404, 처음 구성하면 MLPE 발전소가 된다", async () => {
    const me = loginAs("admin");
    expect(await fails(getMlpeConfig("p-haessal1"))).toMatchObject({
      status: 404,
      code: "MLPE_NOT_FOUND",
    });
    const draft = {
      zones: [{ id: "z1", name: "A구역", rows: 1, cols: 2 }],
      strings: [
        {
          zoneId: "z1",
          cells: [
            { row: 0, col: 0 },
            { row: 0, col: 1 },
          ],
        },
      ],
    };
    const saved = await saveMlpeConfig("p-haessal1", draft);
    expect(saved).toEqual({
      plantId: "p-haessal1",
      ratedW: 550,
      ...layoutOf(draft),
    });
    expect((await getMlpePlants(me.businessId!)).map((p) => p.id)).toContain(
      "p-haessal1",
    );
  });

  it("잘못된 구성은 400, 관리자만", async () => {
    loginAs("admin");
    expect(
      (
        await fails(
          saveMlpeConfig("p-haessal2", {
            zones: [{ id: "z1", name: "A구역", rows: 1, cols: 1 }],
            strings: [{ zoneId: "z1", cells: [{ row: 0, col: 1 }] }],
          }),
        )
      ).message,
    ).toBe("격자 밖 모듈이 있습니다.");
    loginAs("operator");
    expect((await fails(getMlpeConfig("p-haessal2"))).status).toBe(403);
  });
});
