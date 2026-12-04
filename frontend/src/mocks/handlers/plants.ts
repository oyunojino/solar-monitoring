import { http } from "msw";
import { isPeriodUnit } from "@/domain/monitoring/period";
import { db } from "../data/db";
import { errorResponse, forbidden, withAuth } from "./http";

/** /api/plants/{plantId}/... 에서 발전소 ID */
const plantIdOf = (request: Request) =>
  decodeURIComponent(new URL(request.url).pathname.split("/")[3] ?? "");

const notFound = () =>
  errorResponse(404, "PLANT_NOT_FOUND", "발전소를 찾을 수 없습니다.");

const PERIOD_ERRORS = {
  invalid: ["INVALID_PERIOD", "조회 조건이 올바르지 않습니다."],
  before_install: ["BEFORE_INSTALL", "설치일 이전 기간은 조회할 수 없습니다."],
  future: ["FUTURE_PERIOD", "아직 오지 않은 기간은 조회할 수 없습니다."],
} as const;

function periodError(kind: keyof typeof PERIOD_ERRORS) {
  const [code, message] = PERIOD_ERRORS[kind];
  return errorResponse(400, code, message);
}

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
      const result = db.plantRealtime(me, plantIdOf(request));
      if (result === "forbidden") return forbidden();
      if (result === "not_found") return notFound();
      return Response.json(result);
    }),
  ),

  http.get(
    "*/api/plants/:plantId/control",
    withAuth(({ request }, me) => {
      const result = db.plantControl(me, plantIdOf(request));
      if (result === "forbidden") return forbidden();
      if (result === "not_found") return notFound();
      return Response.json(result);
    }),
  ),

  http.get(
    "*/api/plants/:plantId/history",
    withAuth(({ request }, me) => {
      const params = new URL(request.url).searchParams;
      const unit = params.get("unit");
      if (!isPeriodUnit(unit))
        return errorResponse(400, ...PERIOD_ERRORS.invalid);
      const result = db.plantHistory(
        me,
        plantIdOf(request),
        unit,
        params.get("date") ?? "",
      );
      if (result === "forbidden") return forbidden();
      if (result === "not_found") return notFound();
      if (typeof result === "string") return periodError(result);
      return Response.json(result);
    }),
  ),
];
