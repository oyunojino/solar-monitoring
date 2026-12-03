"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { updateMyBusiness } from "@/api/session";
import type { Me } from "@/api/types";
import { meQueryKey, useMe } from "@/features/session";
import { useBusinessSelection } from "./store";

/** 조회 기준 사업자를 정한다. 관리자만 고를 수 있고, 나머지는 소속 사업자로 고정된다. */
export function resolveBusinessId(
  me: Me | undefined,
  selectedId: string | null,
) {
  if (!me) return undefined;
  if (me.role === "admin") return selectedId ?? me.businessId;
  return me.businessId;
}

export function useBusinessId(): string | undefined {
  const { data: me } = useMe();
  const selectedId = useBusinessSelection((s) => s.selectedId);
  return resolveBusinessId(me, selectedId);
}

/** 관리자가 사업자를 바꾼다. 화면에는 바로 반영하고, 다음 로그인을 위해 서버에도 저장한다. */
export function useChangeBusiness() {
  const queryClient = useQueryClient();
  const { selectedId, select, clear } = useBusinessSelection();

  return useMutation({
    mutationFn: updateMyBusiness,
    onMutate: (businessId) => {
      const previous = selectedId;
      select(businessId);
      return { previous };
    },
    onSuccess: (me) => queryClient.setQueryData(meQueryKey, me),
    onError: (_error, _businessId, context) => {
      if (context?.previous) select(context.previous);
      else clear();
    },
  });
}

export const businessQueryKey = (
  businessId: string | undefined,
  ...key: readonly unknown[]
) => ["business", businessId, ...key] as const;

/**
 * 사업자 범위의 조회. query key에 사업자 ID가 들어가므로 사업자를 바꾸면 모든 메뉴의 데이터를 다시 조회한다.
 */
export function useBusinessQuery<T>(
  key: readonly unknown[],
  queryFn: (businessId: string) => Promise<T>,
  options?: Omit<UseQueryOptions<T>, "queryKey" | "queryFn" | "enabled"> & {
    /** 사업자가 정해진 뒤에도 더 기다릴 조건 */
    enabled?: boolean;
  },
) {
  const businessId = useBusinessId();
  const { enabled = true, ...rest } = options ?? {};
  return useQuery({
    ...rest,
    queryKey: businessQueryKey(businessId, ...key),
    queryFn: () => queryFn(businessId!),
    enabled: businessId !== undefined && enabled,
  });
}
