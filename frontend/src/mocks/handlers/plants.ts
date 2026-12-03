import { http } from "msw";
import { db } from "../data/db";
import { errorResponse, forbidden, withAuth } from "./http";

export const plantHandlers = [
  http.get(
    "*/api/plants",
    withAuth(({ request }, me) => {
      const businessId =
        new URL(request.url).searchParams.get("businessId") ?? "";
      const list = db.plantList(me, businessId);
      return list ? Response.json(list) : forbidden();
    }),
  ),

  http.get(
    "*/api/plants/:plantId/realtime",
    withAuth(({ request }, me) => {
      const plantId = decodeURIComponent(
        new URL(request.url).pathname.split("/").at(-2) ?? "",
      );
      const result = db.plantRealtime(me, plantId);
      if (result === "forbidden") return forbidden();
      if (result === "not_found") {
        return errorResponse(
          404,
          "PLANT_NOT_FOUND",
          "발전소를 찾을 수 없습니다.",
        );
      }
      return Response.json(result);
    }),
  ),
];
