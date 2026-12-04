import { http } from "msw";
import type { MlpeTrendUnit } from "@/api/types";
import { isPeriodUnit } from "@/domain/monitoring/period";
import { db } from "../data/db";
import { mlpeHistory, mlpeOf, mlpeRealtime, mlpeTrend } from "../data/mlpe";
import { errorResponse, forbidden, withAuth } from "./http";

const notFound = () =>
  errorResponse(404, "MLPE_NOT_FOUND", "MLPE 발전소를 찾을 수 없습니다.");

const PERIOD_ERRORS = {
  invalid: ["INVALID_PERIOD", "조회 조건이 올바르지 않습니다."],
  before_install: ["BEFORE_INSTALL", "설치일 이전 기간은 조회할 수 없습니다."],
  future: ["FUTURE_PERIOD", "아직 오지 않은 기간은 조회할 수 없습니다."],
} as const;
function periodError(kind: keyof typeof PERIOD_ERRORS) {
  const [code, message] = PERIOD_ERRORS[kind];
  return errorResponse(400, code, message);
}

/** /api/mlpe/plants/{plantId}/... */
const segments = (request: Request) =>
  new URL(request.url).pathname.split("/").map(decodeURIComponent);

/** 권한을 확인하고 처리한다. */
const guarded = (handle: (request: Request, plantId: string) => Response) =>
  withAuth(({ request }, me) => {
    const plantId = segments(request)[4] ?? "";
    const access = db.mlpeAccess(me, plantId);
    if (access === "forbidden") return forbidden();
    if (access === "not_found") return notFound();
    return handle(request, plantId);
  });

export const mlpeHandlers = [
  /** MLPE 발전소 목록: ?businessId= */
  http.get(
    "*/api/mlpe/plants",
    withAuth(({ request }, me) => {
      const list = db.mlpePlants(
        me,
        new URL(request.url).searchParams.get("businessId") ?? "",
      );
      return list ? Response.json(list) : forbidden();
    }),
  ),

  /** 구성: 구역·행열·모듈·스트링 */
  http.get(
    "*/api/mlpe/plants/:plantId/layout",
    guarded((_, plantId) => Response.json(mlpeOf(plantId)!.layout)),
  ),

  /** 실시간 (MLPE-004, 005) */
  http.get(
    "*/api/mlpe/plants/:plantId/realtime",
    guarded((_, plantId) => Response.json(mlpeRealtime(plantId, new Date()))),
  ),

  /** 이력 (MLPE-001, 002): ?unit=&date= */
  http.get(
    "*/api/mlpe/plants/:plantId/history",
    guarded((request, plantId) => {
      const p = new URL(request.url).searchParams;
      const unit = p.get("unit");
      if (!isPeriodUnit(unit)) return periodError("invalid");
      const result = mlpeHistory(
        plantId,
        unit,
        p.get("date") ?? "",
        new Date(),
      )!;
      return typeof result === "string"
        ? periodError(result)
        : Response.json(result);
    }),
  ),

  /** 모듈 상세 추이 (MLPE-003, 006): ?unit=realtime|day|month|year&date= */
  http.get(
    "*/api/mlpe/plants/:plantId/modules/:moduleId/trend",
    guarded((request, plantId) => {
      const p = new URL(request.url).searchParams;
      const unit = p.get("unit");
      if (unit !== "realtime" && !isPeriodUnit(unit))
        return periodError("invalid");
      const moduleId = segments(request)[6] ?? "";
      const result = mlpeTrend(
        plantId,
        moduleId,
        unit as MlpeTrendUnit,
        p.get("date") ?? "",
        new Date(),
      )!;
      if (result === "module_not_found")
        return errorResponse(
          404,
          "MODULE_NOT_FOUND",
          "모듈을 찾을 수 없습니다.",
        );
      return typeof result === "string"
        ? periodError(result)
        : Response.json(result);
    }),
  ),
];
