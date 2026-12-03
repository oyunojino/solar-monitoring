import { api } from "./client";
import type {
  PeriodUnit,
  PlantHistory,
  PlantListItem,
  PlantRealtime,
} from "./types";

/** 발전소 선택 목록. 발전소 이름순 */
export const getPlants = (businessId: string) =>
  api.get<PlantListItem[]>(
    `/api/plants?businessId=${encodeURIComponent(businessId)}`,
  );

export const getPlantRealtime = (plantId: string) =>
  api.get<PlantRealtime>(`/api/plants/${encodeURIComponent(plantId)}/realtime`);

export const getPlantHistory = (
  plantId: string,
  unit: PeriodUnit,
  date: string,
) =>
  api.get<PlantHistory>(
    `/api/plants/${encodeURIComponent(plantId)}/history?unit=${unit}&date=${encodeURIComponent(date)}`,
  );
