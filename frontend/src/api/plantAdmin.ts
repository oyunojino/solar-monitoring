import type { MlpeDraft } from "@/domain/mlpe/edit";
import { api } from "./client";
import { toQuery } from "./query";
import type {
  Device,
  DeviceInput,
  DeviceQuery,
  MlpeLayout,
  PlantInput,
  PlantProfile,
  PlantProfileList,
  PlantProfileQuery,
} from "./types";

const plantPath = (plantId: string) =>
  `/api/plant-profiles/${encodeURIComponent(plantId)}`;
const devicePath = (deviceId: string) =>
  `/api/devices/${encodeURIComponent(deviceId)}`;
const mlpePath = (plantId: string) =>
  `/api/mlpe/plants/${encodeURIComponent(plantId)}/config`;

/** 발전소 목록·검색 (PLNT-001) */
export const getPlantProfiles = (query: PlantProfileQuery) =>
  api.get<PlantProfileList>(`/api/plant-profiles?${toQuery(query)}`);

/** 발전소 상세 (PLNT-002) */
export const getPlantProfile = (plantId: string) =>
  api.get<PlantProfile>(plantPath(plantId));

/** 발전소 등록 (PLNT-003): 고른 사업자에 */
export const createPlant = (businessId: string, input: PlantInput) =>
  api.post<PlantProfile>(
    `/api/plant-profiles?${toQuery({ businessId })}`,
    input,
  );

/** 발전소 수정 (PLNT-003) */
export const updatePlant = (plantId: string, input: PlantInput) =>
  api.put<PlantProfile>(plantPath(plantId), input);

/** 설비 목록·검색 (DEV-003): 그 발전소 설비 + 미연결 설비 */
export const getDevices = (query: DeviceQuery) =>
  api.get<Device[]>(`/api/devices?${toQuery(query)}`);

/** 설비 등록 (DEV-001) */
export const createDevice = (input: DeviceInput) =>
  api.post<Device>("/api/devices", input);

/** 설비 연결·해제 (DEV-002) */
export const linkDevice = (deviceId: string, plantId: string) =>
  api.post<Device>(`${devicePath(deviceId)}/link`, { plantId });
export const unlinkDevice = (deviceId: string) =>
  api.post<Device>(`${devicePath(deviceId)}/unlink`);

/** MLPE 구성 편집 (EDIT-002). MLPE가 없으면 404 MLPE_NOT_FOUND */
export const getMlpeConfig = (plantId: string) =>
  api.get<MlpeLayout>(mlpePath(plantId));
export const saveMlpeConfig = (plantId: string, draft: MlpeDraft) =>
  api.put<MlpeLayout>(mlpePath(plantId), draft);
