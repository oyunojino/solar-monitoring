import { http } from "msw";
import type { PointStatus } from "@/domain/equipment/points";
import type { RtuLogResult } from "@/domain/equipment/rtu";
import { db } from "../data/db";
import { errorResponse, forbidden, withAuth } from "./http";

const oneOf = <T extends string>(
  list: readonly T[],
  v: string | null,
): T | "" => (list.includes(v as T) ? (v as T) : "");

export const equipmentHandlers = [
  /** 설비 포인트 (PNT-001): ?plantId=&deviceId=&status=&q= */
  http.get(
    "*/api/points",
    withAuth(({ request }, me) => {
      const p = new URL(request.url).searchParams;
      const result = db.plantPoints(me, {
        plantId: p.get("plantId") ?? "",
        deviceId: p.get("deviceId") ?? "",
        status: oneOf<PointStatus>(["normal", "old"], p.get("status")),
        q: p.get("q") ?? "",
      });
      if (result === "forbidden") return forbidden();
      if (result === "not_found")
        return errorResponse(
          404,
          "PLANT_NOT_FOUND",
          "발전소를 찾을 수 없습니다.",
        );
      return Response.json(result);
    }),
  ),

  /** RTU 목록 (RTU-001): ?businessId= */
  http.get(
    "*/api/rtus",
    withAuth(({ request }, me) => {
      const result = db.rtuList(
        me,
        new URL(request.url).searchParams.get("businessId") ?? "",
      );
      return result === "forbidden" ? forbidden() : Response.json(result);
    }),
  ),

  /** RTU 통신 로그 (RTU-002): ?from=&to=&result=&page= */
  http.get(
    "*/api/rtus/:rtuId/logs",
    withAuth(({ request }, me) => {
      const url = new URL(request.url);
      const p = url.searchParams;
      const id = decodeURIComponent(url.pathname.split("/").at(-2) ?? "");
      const result = db.rtuLogs(me, id, {
        from: p.get("from") ?? "",
        to: p.get("to") ?? "",
        result: oneOf<RtuLogResult>(
          ["success", "failure", "duplicate"],
          p.get("result"),
        ),
        page: Number(p.get("page")) || 1,
      });
      if (result === "forbidden") return forbidden();
      if (result === "not_found")
        return errorResponse(404, "RTU_NOT_FOUND", "RTU를 찾을 수 없습니다.");
      return Response.json(result);
    }),
  ),
];
