import type { ApiErrorBody } from "@/api/types";

export const errorResponse = (
  status: number,
  code: string,
  message: string,
): Response =>
  Response.json({ code, message } satisfies ApiErrorBody, { status });

export const forbidden = () =>
  errorResponse(403, "FORBIDDEN", "권한이 없습니다.");
