"use client";

import { getPlants } from "@/api/plants";
import type { PlantListItem } from "@/api/types";
import { useBusinessQuery } from "@/features/business";

/** 볼 수 있는 발전소 목록(이름순). 실시간·발전소 모니터링 등 발전소를 고르는 화면이 같이 쓴다. */
export const usePlantList = () => useBusinessQuery(["plants"], getPlants);

/** 주소의 발전소가 없거나 볼 수 없으면 목록 맨 위(이름순 첫 번째) */
export function resolvePlant(
  plants: readonly PlantListItem[],
  requestedId: string | null,
): PlantListItem | undefined {
  return plants.find((p) => p.id === requestedId) ?? plants[0];
}

export const PLANT_PARAM = "plant";
