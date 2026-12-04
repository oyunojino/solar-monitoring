/**
 * 발전소·설비 관리와 MLPE 구성 편집의 서버 쪽 상태 (PLNT-001 ~ 003, DEV-001 ~ 003, EDIT-002).
 * 가짜 API 메모리에만 저장하므로 새로고침하면 처음 데이터로 돌아간다(백엔드 전까지).
 * 쓰기는 관리자만, 읽기는 볼 수 있는 발전소만 허용한다.
 */
import type {
  Device,
  DeviceQuery,
  Me,
  MlpeLayout,
  PlantProfile,
  PlantProfileList,
  PlantProfileQuery,
} from "@/api/types";
import { checkDraft, type MlpeDraft } from "@/domain/mlpe/edit";
import {
  checkDeviceDraft,
  type DeviceInput,
  isSensor,
  numberText,
} from "@/domain/equipment/devices";
import { periodKey } from "@/domain/monitoring/period";
import {
  checkPlantDraft,
  type GridType,
  type PlantContract,
  type PlantDraftErrors,
  type PlantInput,
  provinceOf,
} from "@/domain/plant/profile";
import { forgetAlarmHistory } from "./alarms";
import { forgetControlHistory } from "./controls";
import { db } from "./db";
import { forgetMlpe, mlpeLayoutOf, resetMlpe, saveMlpeLayout } from "./mlpe";
import { PLANTS, type PlantSeed } from "./plants";
import { resetSimState } from "./simState";
import { forgetPlantModel, hashOf } from "./sim";

type Extra = { gridType: GridType; contract: PlantContract };

const ORIGINAL: PlantSeed[] = PLANTS.map((p) => ({ ...p }));
const extras = new Map<string, Extra>();
let devices: Device[] = [];
let serial = { inverter: 0, sensor: 0 };
let newPlantNo = 0;

const pad3 = (n: number) => String(n).padStart(3, "0");
function nextDeviceId(type: Device["type"]) {
  if (isSensor(type)) return `SEN-${pad3(++serial.sensor)}`;
  return `INV-${pad3(++serial.inverter)}`;
}

/** 처음 계약 정보(가상): 고정가격계약 2/3, 현물 1/3 */
function defaultExtra(seed: PlantSeed): Extra {
  const h = hashOf(`${seed.id}-contract`);
  const spot = h % 3 === 0;
  return {
    gridType: seed.voltageType === "phase" ? "low" : "high",
    contract: {
      type: spot ? "spot" : "fixed",
      unitPrice: spot ? null : 150 + (h % 200) / 10,
      recWeight: [1, 1.2, 1.5][h % 3 === 0 ? 0 : h % 2 ? 1 : 0],
    },
  };
}
const extraOf = (seed: PlantSeed) => extras.get(seed.id) ?? defaultExtra(seed);

function initialDevices(): Device[] {
  const list: Device[] = [];
  const add = (d: Omit<Device, "id" | "plantName">) =>
    list.push({ ...d, id: nextDeviceId(d.type), plantName: null });
  for (const p of PLANTS) {
    const each = Math.round((p.capacityKw / p.inverterCount) * 10) / 10;
    for (let i = 0; i < p.inverterCount; i++)
      add({
        type: "inverter",
        model: `SV-${Math.round(each)}K (가상)`,
        ratedKw: each,
        plantId: p.id,
      });
    add({
      type: "irradiance_sensor",
      model: "IR-100 (가상)",
      ratedKw: null,
      plantId: p.id,
    });
    add({
      type: "temperature_sensor",
      model: "TP-10 (가상)",
      ratedKw: null,
      plantId: p.id,
    });
  }
  // 예비 설비(미연결)
  add({
    type: "inverter",
    model: "SV-100K (가상)",
    ratedKw: 100,
    plantId: null,
  });
  add({
    type: "temperature_sensor",
    model: "TP-10 (가상)",
    ratedKw: null,
    plantId: null,
  });
  return list;
}

/** 테스트마다, 새로고침마다 처음 상태로 */
export function resetAdmin() {
  PLANTS.length = ORIGINAL.length;
  ORIGINAL.forEach((o, i) => {
    PLANTS[i] = Object.assign(PLANTS[i] ?? {}, o);
    forgetPlantModel(o.id);
  });
  extras.clear();
  serial = { inverter: 0, sensor: 0 };
  newPlantNo = 0;
  devices = initialDevices();
  resetMlpe();
  resetSimState();
  forgetGenerated();
}

/** 발전소 목록·정보가 바뀌면 이름 등이 담긴 생성 이력을 다시 만든다. */
function forgetGenerated() {
  forgetAlarmHistory();
  forgetControlHistory();
}
resetAdmin();

const seedOf = (id: string) => PLANTS.find((p) => p.id === id);
const withName = (d: Device): Device => ({
  ...d,
  plantName: d.plantId ? (seedOf(d.plantId)?.name ?? null) : null,
});

function profileOf(seed: PlantSeed): PlantProfile {
  const own = devices.filter((d) => d.plantId === seed.id);
  const inverters = own.filter((d) => d.type === "inverter");
  const layout = mlpeLayoutOf(seed.id);
  return {
    id: seed.id,
    businessId: seed.businessId,
    name: seed.name,
    region: seed.region,
    capacityKw: seed.capacityKw,
    installedOn: seed.installedOn,
    ...extraOf(seed),
    equipment: {
      inverterCount: inverters.length,
      inverterKw:
        Math.round(inverters.reduce((s, d) => s + (d.ratedKw ?? 0), 0) * 10) /
        10,
      sensorCount: own.length - inverters.length,
      mlpeModuleCount: layout ? layout.modules.length : null,
    },
  };
}

type NotAllowed = "forbidden" | "not_found";

/** 볼 수 있는 발전소인지(읽기) */
function readable(me: Me, plantId: string): PlantSeed | NotAllowed {
  const seed = seedOf(plantId);
  if (!seed) return "not_found";
  return db.visiblePlantIds(me, seed.businessId)?.has(plantId)
    ? seed
    : "forbidden";
}
/** 관리자만(쓰기) */
function writable(me: Me, plantId: string): PlantSeed | NotAllowed {
  if (me.role !== "admin") return "forbidden";
  return readable(me, plantId);
}

/** 입력(숫자)을 글자 그대로 다시 검사한다. */
function checkInput(
  input: Partial<PlantInput> | null,
  takenNames: string[],
  now: Date,
) {
  const c = input?.contract;
  return checkPlantDraft(
    {
      name: typeof input?.name === "string" ? input.name : "",
      region: typeof input?.region === "string" ? input.region : "",
      capacityKw: numberText(input?.capacityKw),
      installedOn:
        typeof input?.installedOn === "string" ? input.installedOn : "",
      gridType: input?.gridType === "low" ? "low" : "high",
      contractType: c?.type === "spot" ? "spot" : "fixed",
      unitPrice: numberText(c?.unitPrice),
      recWeight: numberText(c?.recWeight),
    },
    { today: periodKey("day", now), takenNames },
  );
}

export type Invalid = { invalid: PlantDraftErrors };

export const admin = {
  /** 발전소 목록·검색 (PLNT-001): 이름(포함)·시·도, 이름순 */
  plantProfiles(
    me: Me,
    query: PlantProfileQuery,
  ): PlantProfileList | "forbidden" {
    const ids = db.visiblePlantIds(me, query.businessId);
    if (!ids) return "forbidden";
    const visible = PLANTS.filter((p) => ids.has(p.id));
    const q = query.q?.trim() ?? "";
    const items = visible
      .filter(
        (p) =>
          (!q || p.name.includes(q)) &&
          (!query.province || provinceOf(p.region) === query.province),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "ko"))
      .map(profileOf);
    const provinces = [
      ...new Set(visible.map((p) => provinceOf(p.region))),
    ].sort((a, b) => a.localeCompare(b, "ko"));
    return { items, provinces };
  },

  /** 발전소 상세 (PLNT-002) */
  plantProfile(me: Me, plantId: string): PlantProfile | NotAllowed {
    const seed = readable(me, plantId);
    return typeof seed === "string" ? seed : profileOf(seed);
  },

  /** 발전소 등록 (PLNT-003): 관리자만, 고른 사업자에 */
  createPlant(
    me: Me,
    businessId: string,
    input: Partial<PlantInput> | null,
    now = new Date(),
  ): PlantProfile | Invalid | "forbidden" {
    if (me.role !== "admin" || !db.canAccessBusiness(me, businessId))
      return "forbidden";
    const checked = checkInput(
      input,
      PLANTS.map((p) => p.name),
      now,
    );
    if (!checked.ok) return { invalid: checked.errors };
    const v = checked.input;
    const seed: PlantSeed = {
      id: `p-new${++newPlantNo}`,
      businessId,
      name: v.name,
      region: v.region,
      latitude: 36.5,
      longitude: 127.8,
      capacityKw: v.capacityKw,
      // 설비가 연결되지 않은 새 발전소: 모니터링 값은 없다(시뮬레이터는 13단계).
      inverterCount: 0,
      voltageType: v.gridType === "low" ? "phase" : "line",
      performance: 0.45,
      installedOn: v.installedOn,
    };
    PLANTS.push(seed);
    forgetGenerated();
    extras.set(seed.id, { gridType: v.gridType, contract: v.contract });
    return profileOf(seed);
  },

  /** 발전소 수정 (PLNT-003): 관리자만 */
  updatePlant(
    me: Me,
    plantId: string,
    input: Partial<PlantInput> | null,
    now = new Date(),
  ): PlantProfile | Invalid | NotAllowed {
    const seed = writable(me, plantId);
    if (typeof seed === "string") return seed;
    const checked = checkInput(
      input,
      PLANTS.filter((p) => p.id !== plantId).map((p) => p.name),
      now,
    );
    if (!checked.ok) return { invalid: checked.errors };
    const v = checked.input;
    const remodel =
      seed.capacityKw !== v.capacityKw || seed.installedOn !== v.installedOn;
    Object.assign(seed, {
      name: v.name,
      region: v.region,
      capacityKw: v.capacityKw,
      installedOn: v.installedOn,
    });
    extras.set(seed.id, { gridType: v.gridType, contract: v.contract });
    forgetGenerated();
    if (remodel) {
      forgetPlantModel(seed.id);
      forgetMlpe(seed.id);
    }
    return profileOf(seed);
  },

  /** 설비 목록·검색 (DEV-003): 그 발전소 설비 + 미연결 설비. 관리자만 */
  devices(me: Me, query: DeviceQuery): Device[] | NotAllowed {
    const seed = writable(me, query.plantId);
    if (typeof seed === "string") return seed;
    return devices
      .filter(
        (d) =>
          (d.plantId === seed.id || d.plantId === null) &&
          (!query.type || d.type === query.type) &&
          (query.link === "linked"
            ? d.plantId !== null
            : query.link === "unlinked"
              ? d.plantId === null
              : true),
      )
      .sort(
        (a, b) =>
          Number(a.plantId === null) - Number(b.plantId === null) ||
          a.id.localeCompare(b.id),
      )
      .map(withName);
  },

  /** 설비 등록 (DEV-001): 미연결로 */
  createDevice(
    me: Me,
    input: Partial<DeviceInput> | null,
  ): Device | { invalid: Record<string, string> } | "forbidden" {
    if (me.role !== "admin") return "forbidden";
    const type = input?.type;
    if (
      type !== "inverter" &&
      type !== "irradiance_sensor" &&
      type !== "temperature_sensor"
    )
      return { invalid: { type: "설비 종류를 고르세요." } };
    const checked = checkDeviceDraft({
      type,
      model: typeof input?.model === "string" ? input.model : "",
      ratedKw: numberText(input?.ratedKw),
    });
    if (!checked.ok) return { invalid: checked.errors };
    const device: Device = {
      ...checked.input,
      id: nextDeviceId(type),
      plantId: null,
      plantName: null,
    };
    devices.push(device);
    return device;
  },

  /** 발전소별 설비 연결 (DEV-002). 다른 발전소에 연결된 설비는 먼저 해제해야 한다. */
  linkDevice(
    me: Me,
    deviceId: string,
    plantId: string,
  ): Device | NotAllowed | "linked" {
    const seed = writable(me, plantId);
    if (typeof seed === "string") return seed;
    const device = devices.find((d) => d.id === deviceId);
    if (!device) return "not_found";
    if (device.plantId === seed.id) return withName(device);
    if (device.plantId) return "linked";
    device.plantId = seed.id;
    return withName(device);
  },

  /** 설비 연결 해제 (DEV-002) */
  unlinkDevice(me: Me, deviceId: string): Device | NotAllowed {
    const device = devices.find((d) => d.id === deviceId);
    if (!device) return "not_found";
    if (device.plantId) {
      const seed = writable(me, device.plantId);
      if (typeof seed === "string") return seed;
    } else if (me.role !== "admin") return "forbidden";
    device.plantId = null;
    return withName(device);
  },

  /** MLPE 구성 (EDIT-002). 없으면 "none" */
  mlpeConfig(me: Me, plantId: string): MlpeLayout | NotAllowed | "none" {
    const seed = writable(me, plantId);
    if (typeof seed === "string") return seed;
    return mlpeLayoutOf(plantId) ?? "none";
  },

  /** MLPE 구성 저장 (EDIT-002) */
  saveMlpe(
    me: Me,
    plantId: string,
    draft: MlpeDraft | null,
  ): MlpeLayout | NotAllowed | { invalid: string } {
    const seed = writable(me, plantId);
    if (typeof seed === "string") return seed;
    if (
      !draft ||
      !Array.isArray(draft.zones) ||
      !Array.isArray(draft.strings) ||
      !draft.zones.length
    )
      return { invalid: "구역이 하나 이상 있어야 합니다." };
    const error = checkDraft(draft);
    if (error) return { invalid: error };
    return saveMlpeLayout(plantId, draft);
  },
};
