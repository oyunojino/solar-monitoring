"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { login, logout } from "@/api/auth";
import type { LoginRequest } from "@/api/types";
import { useBusinessSelection } from "@/features/business";
import { meQueryKey } from "@/features/session";
import { LOGIN_PATH } from "./redirect";

/** 이전 계정의 조회 결과와 사업자 선택이 남지 않게 지운다. */
export function useClearSession() {
  const queryClient = useQueryClient();
  const clearBusiness = useBusinessSelection((s) => s.clear);
  return useCallback(() => {
    queryClient.clear();
    clearBusiness();
  }, [queryClient, clearBusiness]);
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

/**
 * 로그아웃하고 로그인 화면으로 간다. 이전 조회 결과와 사업자 선택은 로그인 화면에서 지운다.
 * 보호된 화면이 떠 있는 동안 지우면 다시 조회하며 401이 나서 엉뚱한 경로로 이동한다.
 */
export function useLogout() {
  const router = useRouter();
  return useMutation({
    mutationFn: logout,
    onSettled: () => router.replace(LOGIN_PATH),
  });
}
