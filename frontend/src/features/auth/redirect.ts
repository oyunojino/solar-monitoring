import { HOME_PATH } from "@/config/menu";

export const LOGIN_PATH = "/login";

/** 로그인 후 이동할 경로. 사이트 안의 경로만 허용하고, 아니면 통합 대시보드로 보낸다. */
export function safeNextPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\")
  ) {
    return HOME_PATH;
  }
  if (next === LOGIN_PATH || next.startsWith(`${LOGIN_PATH}?`))
    return HOME_PATH;
  return next;
}

export function loginPathFor(currentPath: string): string {
  return `${LOGIN_PATH}?next=${encodeURIComponent(currentPath)}`;
}
