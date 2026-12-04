import { getAccessToken, setAccessToken } from "./token";
import type { ApiErrorBody, TokenResponse } from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const isUnauthorized = (error: unknown) =>
  error instanceof ApiError && error.status === 401;

/** 브라우저에서 가짜 API(MSW)를 쓰면 워커가 준비될 때까지 기다린다. */
async function waitForMocks() {
  if (typeof window === "undefined") return;
  if (process.env.NEXT_PUBLIC_API_MOCKING !== "enabled") return;
  const { startMockWorker } = await import("@/mocks/browser");
  await startMockWorker();
}

function toUrl(path: string): string {
  const origin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;
  return new URL(`${BASE_URL}${path}`, origin).toString();
}

async function send(path: string, init: RequestInit): Promise<Response> {
  await waitForMocks();
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  // 리프레시 토큰 쿠키를 함께 보낸다.
  return fetch(toUrl(path), { ...init, headers, credentials: "include" });
}

async function toError(res: Response): Promise<ApiError> {
  const body = (await res
    .json()
    .catch(() => null)) as Partial<ApiErrorBody> | null;
  return new ApiError(
    res.status,
    body?.code ?? "UNKNOWN",
    body?.message ?? `요청에 실패했습니다. (${res.status})`,
  );
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/* ---------- 토큰 갱신 ---------- */

let refreshing: Promise<boolean> | null = null;
let onAuthFailure: (() => void) | null = null;

/** 갱신까지 실패해 로그인이 풀렸을 때 할 일(로그인 화면 이동 등)을 등록한다. */
export function setAuthFailureHandler(handler: (() => void) | null) {
  onAuthFailure = handler;
}

/**
 * 리프레시 토큰(쿠키)으로 새 액세스 토큰을 받는다.
 * 여러 요청이 동시에 불러도 갱신 요청은 한 번만 보낸다.
 */
export function refreshAccessToken(): Promise<boolean> {
  refreshing ??= send("/api/auth/refresh", { method: "POST" })
    .then((res) => parse<TokenResponse>(res))
    .then(({ accessToken }) => {
      setAccessToken(accessToken);
      return true;
    })
    .catch(() => {
      setAccessToken(null);
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const AUTH_PATH = "/api/auth/";

/** API 요청. 401이면 토큰을 갱신하고 한 번 다시 보낸다. 갱신도 실패하면 로그인이 풀린 것으로 처리한다. */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await send(path, init);
  if (res.status !== 401 || path.startsWith(AUTH_PATH)) return parse<T>(res);

  if (await refreshAccessToken()) return parse<T>(await send(path, init));

  onAuthFailure?.();
  throw await toError(res);
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  put: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: JSON.stringify(body) }),
};

/**
 * 스트림 응답(SSE 등)을 그대로 돌려준다. 인증·토큰 갱신은 apiFetch와 같다.
 * 실패 응답이면 ApiError를 던진다.
 */
export async function apiStream(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  let res = await send(path, init);
  if (res.status === 401) {
    if (await refreshAccessToken()) res = await send(path, init);
    else onAuthFailure?.();
  }
  if (!res.ok) throw await toError(res);
  return res;
}
