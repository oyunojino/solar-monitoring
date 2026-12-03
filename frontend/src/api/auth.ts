import { api, refreshAccessToken } from "./client";
import { setAccessToken } from "./token";
import type { LoginRequest, LoginResponse } from "./types";

export async function login(request: LoginRequest): Promise<LoginResponse> {
  const res = await api.post<LoginResponse>("/api/auth/login", request);
  setAccessToken(res.accessToken);
  return res;
}

/** 저장된 세션(리프레시 토큰)이 있으면 로그인 상태로 되살린다. */
export const restoreSession = () => refreshAccessToken();

export async function logout(): Promise<void> {
  try {
    await api.post<void>("/api/auth/logout");
  } finally {
    setAccessToken(null);
  }
}
