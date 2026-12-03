import { http } from "msw";
import { db } from "../data/db";
import { errorResponse, forbidden, withAuth } from "./http";

export const sessionHandlers = [
  http.get(
    "*/api/me",
    withAuth((_args, me) => Response.json(me)),
  ),

  http.put(
    "*/api/me/business",
    withAuth(async ({ request }, me) => {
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
      return Response.json(db.setBusiness(me.id, businessId));
    }),
  ),
];
