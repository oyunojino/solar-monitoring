import { http } from "msw";
import type { LoginRequest, LoginResponse, TokenResponse } from "@/api/types";
import { ACCESS_TOKEN_TTL_SEC, db } from "../data/db";
import { errorResponse, unauthorized } from "./http";

export const authHandlers = [
  http.post("*/api/auth/login", async ({ request }) => {
    const body = (await request
      .json()
      .catch(() => null)) as Partial<LoginRequest> | null;
    const me = db.findAccount(
      String(body?.loginId ?? ""),
      String(body?.password ?? ""),
    );
    if (!me) {
      return errorResponse(
        401,
        "INVALID_CREDENTIALS",
        "아이디 또는 비밀번호가 올바르지 않습니다.",
      );
    }
    db.startRefreshSession(me.id);
    return Response.json({
      accessToken: db.issueAccessToken(me.id),
      expiresIn: ACCESS_TOKEN_TTL_SEC,
      user: me,
    } satisfies LoginResponse);
  }),

  http.post("*/api/auth/refresh", () => {
    const me = db.refreshSessionUser();
    if (!me) return unauthorized();
    return Response.json({
      accessToken: db.issueAccessToken(me.id),
      expiresIn: ACCESS_TOKEN_TTL_SEC,
    } satisfies TokenResponse);
  }),

  http.post("*/api/auth/logout", () => {
    db.endRefreshSession();
    return new Response(null, { status: 204 });
  }),
];
