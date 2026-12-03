import type { ApiErrorBody } from "./types";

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

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  await waitForMocks();

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");

  const res = await fetch(toUrl(path), {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    const body = (await res
      .json()
      .catch(() => null)) as Partial<ApiErrorBody> | null;
    throw new ApiError(
      res.status,
      body?.code ?? "UNKNOWN",
      body?.message ?? `요청에 실패했습니다. (${res.status})`,
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  put: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: JSON.stringify(body) }),
};
