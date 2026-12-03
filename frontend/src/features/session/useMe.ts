"use client";

import { useQuery } from "@tanstack/react-query";
import { getMe } from "@/api/session";
import type { Role } from "@/api/types";

export const meQueryKey = ["me"] as const;

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: getMe,
    staleTime: Infinity,
  });
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "관리자 계정",
  operator: "운영자 계정",
  customer: "고객 계정",
};
