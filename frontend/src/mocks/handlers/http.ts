import type { ApiErrorBody, Me } from "@/api/types";
import { db } from "../data/db";

export const errorResponse = (
  status: number,
  code: string,
  message: string,
): Response =>
  Response.json({ code, message } satisfies ApiErrorBody, { status });

export const unauthorized = () =>
  errorResponse(401, "UNAUTHORIZED", "로그인이 필요합니다.");

export const forbidden = () =>
  errorResponse(403, "FORBIDDEN", "권한이 없습니다.");

/** 로그인한 사용자만 처리한다. 토큰이 없거나 만료되면 401. */
export function withAuth<Args extends { request: Request }>(
  resolver: (args: Args, me: Me) => Response | Promise<Response>,
) {
  return (args: Args) => {
    const me = db.userFromToken(args.request.headers.get("Authorization"));
    return me ? resolver(args, me) : unauthorized();
  };
}
