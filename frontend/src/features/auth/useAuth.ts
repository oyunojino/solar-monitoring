"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { login, logout } from "@/api/auth";
import type { LoginRequest } from "@/api/types";
import { useBusinessSelection } from "@/features/business";
import { meQueryKey } from "@/features/session";
import { LOGIN_PATH } from "./redirect";

/** 이전 계정의 조회 결과와 사업자 선택이 남지 않게 지운다. */
export function useClearSession() {
  const queryClient = useQueryClient();
  const clearBusiness = useBusinessSelection((s) => s.clear);
  return () => {
    queryClient.clear();
    clearBusiness();
  };
}

export function useLogin(onSuccess: () => void) {
  const queryClient = useQueryClient();
  const clearSession = useClearSession();
  return useMutation({
    mutationFn: (request: LoginRequest) => login(request),
    onSuccess: ({ user }) => {
      clearSession();
      queryClient.setQueryData(meQueryKey, user);
      onSuccess();
    },
  });
}

export function useLogout() {
  const router = useRouter();
  const clearSession = useClearSession();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      clearSession();
      router.replace(LOGIN_PATH);
    },
  });
}
