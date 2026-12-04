import { http } from "msw";
import { db } from "../data/db";
import { simulator } from "../data/simulator";
import { errorResponse, forbidden, withAuth } from "./http";

const plantNotFound = () =>
  errorResponse(404, "PLANT_NOT_FOUND", "발전소를 찾을 수 없습니다.");
const businessOf = (request: Request) =>
  new URL(request.url).searchParams.get("businessId") ?? "";
/** /api/simulator/plants/{plantId}/... */
const plantOf = (request: Request) =>
  decodeURIComponent(new URL(request.url).pathname.split("/")[4] ?? "");
const json = (request: Request) => request.json().catch(() => null);

function respond<T>(result: T | "forbidden" | "not_found") {
  if (result === "forbidden") return forbidden();
  if (result === "not_found") return plantNotFound();
  return Response.json(result);
}

export const simulatorHandlers = [
  /** 상태 (SIM-001, 003): ?businessId= */
  http.get(
    "*/api/simulator",
    withAuth(({ request }, me) =>
      respond(simulator.status(me, businessOf(request))),
    ),
  ),

  /** 날씨 조건 (SIM-001): { weather } */
  http.put(
    "*/api/simulator/plants/:plantId/settings",
    withAuth(async ({ request }, me) => {
      const body = (await json(request)) as { weather?: unknown } | null;
      const result = simulator.setWeather(me, plantOf(request), body?.weather);
      if (result === "invalid")
        return errorResponse(400, "INVALID_INPUT", "날씨 조건을 고르세요.");
      return respond(result);
    }),
  ),

  /** 시작·정지 (SIM-003) */
  http.post(
    "*/api/simulator/plants/:plantId/start",
    withAuth(({ request }, me) =>
      respond(simulator.setRunning(me, plantOf(request), true)),
    ),
  ),
  http.post(
    "*/api/simulator/plants/:plantId/stop",
    withAuth(({ request }, me) =>
      respond(simulator.setRunning(me, plantOf(request), false)),
    ),
  ),

  /** 주입 이력 (SIM-002): ?businessId= */
  http.get(
    "*/api/simulator/injections",
    withAuth(({ request }, me) =>
      respond(simulator.injections(me, businessOf(request))),
    ),
  ),

  /** 이상 상황 주입 (SIM-002) */
  http.post(
    "*/api/simulator/injections",
    withAuth(async ({ request }, me) => {
      const result = simulator.inject(me, await json(request));
      if (typeof result === "object" && "error" in result) {
        const [status, code] =
          result.error === "invalid"
            ? [400, "INVALID_INPUT"]
            : result.error === "not_running"
              ? [409, "SIMULATOR_STOPPED"]
              : [409, "INJECTION_IN_PROGRESS"];
        return errorResponse(status, code, result.message);
      }
      if (result === "forbidden") return forbidden();
      if (result === "not_found") return plantNotFound();
      return Response.json(result, { status: 201 });
    }),
  ),

  /** 마이페이지 (MY-002, 003) */
  http.get(
    "*/api/me/profile",
    withAuth((_, me) => {
      const profile = db.myProfile(me);
      return profile === "forbidden" ? forbidden() : Response.json(profile);
    }),
  ),
];
