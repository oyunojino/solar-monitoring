"use client";

import { useQuery } from "@tanstack/react-query";
import { isUnauthorized } from "@/api/client";
import { getMe } from "@/api/session";
import type { Role } from "@/api/types";

export const meQueryKey = ["me"] as const;

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: getMe,
    staleTime: Infinity,
    // 로그인이 풀린 경우(401)는 다시 시도해도 소용없다.
    retry: (count, error) => !isUnauthorized(error) && count < 1,
  });
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "관리자 계정",
  operator: "운영자 계정",
  customer: "고객 계정",
};
