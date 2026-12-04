import { http } from "msw";
import type {
  ControlListQuery,
  ControlRequestBody,
  ControlResult,
} from "@/api/types";
import { db } from "../data/db";
import { listError } from "./alarms";
import { errorResponse, forbidden, withAuth } from "./http";

const notFound = () =>
  errorResponse(404, "NOT_FOUND", "대상을 찾을 수 없습니다.");

const optional = <T extends string>(v: string | null) =>
  v ? (v as T) : undefined;

export const controlHandlers = [
  /** 제어 이력 (HIS-001). 관리자·운영자만 */
  http.get(
    "*/api/controls",
    withAuth(({ request }, me) => {
      const p = new URL(request.url).searchParams;
      const query: ControlListQuery = {
        businessId: p.get("businessId") ?? "",
        from: p.get("from") ?? "",
        to: p.get("to") ?? "",
        plantId: optional(p.get("plantId")),
        inverterId: optional(p.get("inverterId")),
        requesterId: optional(p.get("requesterId")),
        result: optional<ControlResult>(p.get("result")),
        page: Number(p.get("page") ?? 1),
      };
      const page = db.controlPage(me, query);
      return typeof page === "string" ? listError(page) : Response.json(page);
    }),
  ),

  http.get(
    "*/api/controls/requesters",
    withAuth((_, me) => {
      const list = db.controlRequesters(me);
      return list === "forbidden" ? forbidden() : Response.json(list);
    }),
  ),

  /** 제어 요청 진행 상태 */
  http.get(
    "*/api/controls/:controlId",
    withAuth(({ request }, me) => {
      const id = decodeURIComponent(
        new URL(request.url).pathname.split("/").at(-1) ?? "",
      );
      const result = db.controlRequest(me, id);
      return result === "not_found" ? notFound() : Response.json(result);
    }),
  ),

  /** 인버터 제어 요청 (CTL-006) */
  http.post(
    "*/api/controls",
    withAuth(async ({ request }, me) => {
      const body = (await request
        .json()
        .catch(() => ({}))) as ControlRequestBody;
      const result = db.requestControl(me, body);
      switch (result) {
        case "forbidden":
          return forbidden();
        case "not_found":
          return notFound();
        case "old":
          return errorResponse(
            409,
            "INVERTER_OLD",
            "통신 비정상(OLD) 인버터는 제어를 요청할 수 없습니다.",
          );
        case "pending":
          return errorResponse(
            409,
            "CONTROL_PENDING",
            "처리 중인 제어 요청이 있습니다.",
          );
        case "invalid":
          return errorResponse(
            400,
            "INVALID_SETTING",
            "설정값이 허용 범위를 벗어났습니다.",
          );
        default:
          return Response.json(result, { status: 202 });
      }
    }),
  ),
];
