"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import type { PlantListItem } from "@/api/types";
import { usePlantList } from "./queries";

export const PLANT_PARAM = "plant";

/**
 * 선택 발전소 (MON-004). URL ?plant= 에 둔다.
 * 없거나 볼 수 없는 발전소면 목록 맨 위(이름순 첫 번째)를 고르고 URL을 맞춘다.
 */
export function resolvePlant(
  plants: readonly PlantListItem[],
  requestedId: string | null,
): PlantListItem | undefined {
  return plants.find((p) => p.id === requestedId) ?? plants[0];
}

export function useSelectedPlant() {
  const router = useRouter();
  const pathname = usePathname();
  const requestedId = useSearchParams().get(PLANT_PARAM);
  const list = usePlantList();
  const selected = list.data ? resolvePlant(list.data, requestedId) : undefined;

  const select = useCallback(
    (plantId: string) => {
      router.replace(
        `${pathname}?${PLANT_PARAM}=${encodeURIComponent(plantId)}`,
        {
          scroll: false,
        },
      );
    },
    [router, pathname],
  );

  // 주소의 발전소가 목록에 없으면(사업자 변경, 권한 밖) 실제 선택값으로 맞춘다.
  useEffect(() => {
    if (selected && selected.id !== requestedId) select(selected.id);
  }, [selected, requestedId, select]);

  return { list, selected, select };
}
