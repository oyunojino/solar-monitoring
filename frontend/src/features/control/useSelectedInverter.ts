"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import type { InverterControlStatus } from "@/api/types";
import { PLANT_PARAM } from "@/features/plant";

export const INVERTER_PARAM = "inverter";

/**
 * 선택 인버터. URL ?plant=&inverter= 에 둔다.
 * 없거나 그 발전소의 인버터가 아니면 첫 인버터를 고르고 URL을 맞춘다.
 */
export function useSelectedInverter(
  plantId: string | undefined,
  inverters: readonly InverterControlStatus[] | undefined,
) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const requested = search.get(INVERTER_PARAM);
  const urlPlant = search.get(PLANT_PARAM);
  const selected = inverters?.find((i) => i.id === requested) ?? inverters?.[0];

  const select = useCallback(
    (inverterId: string) => {
      if (!plantId) return;
      const q = new URLSearchParams({
        [PLANT_PARAM]: plantId,
        [INVERTER_PARAM]: inverterId,
      });
      router.replace(`${pathname}?${q}`, { scroll: false });
    },
    [router, pathname, plantId],
  );

  useEffect(() => {
    // 발전소 주소가 맞춰진 뒤에 인버터를 맞춘다.
    if (selected && urlPlant === plantId && selected.id !== requested)
      select(selected.id);
  }, [selected, requested, urlPlant, plantId, select]);

  return { selected, select };
}
