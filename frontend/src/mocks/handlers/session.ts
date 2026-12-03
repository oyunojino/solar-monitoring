import { http, HttpResponse } from "msw";
import type { Me } from "@/api/types";
import { db } from "../data/db";
import { errorResponse, forbidden } from "./http";

export const sessionHandlers = [
  http.get("*/api/me", () => HttpResponse.json<Me>(db.currentUser())),

  http.put("*/api/me/business", async ({ request }) => {
    const me = db.currentUser();
    if (me.role !== "admin") return forbidden();

    const body = (await request.json().catch(() => null)) as {
      businessId?: unknown;
    } | null;
    const businessId = body?.businessId;
    if (
      typeof businessId !== "string" ||
      !db.canAccessBusiness(me, businessId)
    ) {
      return errorResponse(
        400,
        "INVALID_BUSINESS",
        "사업자를 찾을 수 없습니다.",
      );
    }
    return HttpResponse.json<Me>(db.setBusiness(businessId));
  }),
];
