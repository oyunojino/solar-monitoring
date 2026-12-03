"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PLANT_PARAM, usePlantList } from "@/features/plant";
import {
  conditionsQuery,
  type HistoryConditions,
  resolveConditions,
} from "./conditions";

/**
 * 적용된 조회 조건. 주소(?plant=&unit=&date=)에 두어 새로고침, 뒤로 가기, 공유에서 유지한다.
 * 주소 값이 없거나 조회할 수 없으면 실제 조건으로 주소를 맞춘다.
 */
export function useHistoryConditions() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // 화면을 연 시각. 날짜 범위(오늘까지)의 기준
  const [now] = useState(() => new Date());
  const list = usePlantList();

  const params = {
    plant: search.get(PLANT_PARAM),
    unit: search.get("unit"),
    date: search.get("date"),
  };
  const applied = list.data ? resolveConditions(list.data, params, now) : null;
  const normalized =
    !applied ||
    (applied.plantId === params.plant &&
      applied.unit === params.unit &&
      applied.date === params.date);

  useEffect(() => {
    if (applied && !normalized) {
      router.replace(`${pathname}?${conditionsQuery(applied)}`, {
        scroll: false,
      });
    }
  }, [applied, normalized, router, pathname]);

  const apply = useCallback(
    (c: HistoryConditions) =>
      router.push(`${pathname}?${conditionsQuery(c)}`, { scroll: false }),
    [router, pathname],
  );

  return { list, applied, now, apply };
}
