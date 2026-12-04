"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlantList } from "@/features/plant";
import { useMe } from "@/features/session";
import {
  type HistoryParams,
  parseHistoryParams,
  toHistorySearch,
} from "./conditions";

/**
 * 적용된 이력 조회 조건. 주소에 두어 새로고침, 뒤로 가기, 공유에서 유지한다.
 * 주소 값이 없거나 쓸 수 없으면 실제 조건으로 주소를 맞춘다.
 */
export function useHistoryParams() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [now] = useState(() => new Date());
  const me = useMe();
  const plants = usePlantList();
  const canSeeControls = me.data ? me.data.role !== "customer" : false;

  const raw = search.toString();
  const params = useMemo(
    () =>
      plants.data && me.data
        ? parseHistoryParams(new URLSearchParams(raw), {
            now,
            plantIds: new Set(plants.data.map((p) => p.id)),
            canSeeControls,
          })
        : null,
    [raw, plants.data, me.data, now, canSeeControls],
  );
  const normalized = params ? toHistorySearch(params) : null;

  useEffect(() => {
    if (normalized !== null && normalized !== raw) {
      router.replace(`${pathname}?${normalized}`, { scroll: false });
    }
  }, [normalized, raw, router, pathname]);

  const apply = useCallback(
    (p: HistoryParams) =>
      router.push(`${pathname}?${toHistorySearch(p)}`, { scroll: false }),
    [router, pathname],
  );

  /** 기록을 남기지 않고 바꾼다(알람 선택). */
  const replace = useCallback(
    (p: HistoryParams) =>
      router.replace(`${pathname}?${toHistorySearch(p)}`, { scroll: false }),
    [router, pathname],
  );

  return {
    params,
    plants,
    canSeeControls,
    now,
    apply,
    replace,
    loading: plants.isPending || me.isPending,
  };
}
