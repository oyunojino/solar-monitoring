import { api } from "./client";
import type { PlantListItem, PlantRealtime } from "./types";

/** 발전소 선택 목록. 발전소 이름순 */
export const getPlants = (businessId: string) =>
  api.get<PlantListItem[]>(
    `/api/plants?businessId=${encodeURIComponent(businessId)}`,
  );

export const getPlantRealtime = (plantId: string) =>
  api.get<PlantRealtime>(`/api/plants/${encodeURIComponent(plantId)}/realtime`);
