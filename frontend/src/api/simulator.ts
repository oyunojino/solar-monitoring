import type { SimWeather } from "@/domain/simulator/rules";
import { api } from "./client";
import { toQuery } from "./query";
import type {
  MyProfile,
  SimInjectionInput,
  SimInjectionRecord,
  SimPlant,
  SimulatorStatus,
} from "./types";

const plantPath = (plantId: string) =>
  `/api/simulator/plants/${encodeURIComponent(plantId)}`;

/** 시뮬레이터 상태 (SIM-001, 003) */
export const getSimulator = (businessId: string) =>
  api.get<SimulatorStatus>(`/api/simulator?${toQuery({ businessId })}`);

/** 날씨 조건 (SIM-001) */
export const setSimWeather = (plantId: string, weather: SimWeather) =>
  api.put<SimPlant>(`${plantPath(plantId)}/settings`, { weather });

/** 시작·정지 (SIM-003) */
export const startSimulator = (plantId: string) =>
  api.post<SimPlant>(`${plantPath(plantId)}/start`);
export const stopSimulator = (plantId: string) =>
  api.post<SimPlant>(`${plantPath(plantId)}/stop`);

/** 이상 상황 주입·이력 (SIM-002) */
export const getInjections = (businessId: string) =>
  api.get<SimInjectionRecord[]>(
    `/api/simulator/injections?${toQuery({ businessId })}`,
  );
export const injectSimulator = (input: SimInjectionInput) =>
  api.post<SimInjectionRecord>("/api/simulator/injections", input);

/** 마이페이지 (MY-002, 003) */
export const getMyProfile = () => api.get<MyProfile>("/api/me/profile");
