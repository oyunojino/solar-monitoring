import { http } from "msw";
import type { DeviceQuery } from "@/api/types";
import { DEVICE_TYPES, type DeviceType } from "@/domain/equipment/devices";
import { admin } from "../data/admin";
import { errorResponse, forbidden, withAuth } from "./http";

const plantNotFound = () =>
  errorResponse(404, "PLANT_NOT_FOUND", "발전소를 찾을 수 없습니다.");
const deviceNotFound = () =>
  errorResponse(404, "DEVICE_NOT_FOUND", "설비를 찾을 수 없습니다.");
/** 입력 오류: 첫 오류 문구 */
const invalid = (errors: Record<string, string | undefined> | string) =>
  errorResponse(
    400,
    "INVALID_INPUT",
    typeof errors === "string"
      ? errors
      : (Object.values(errors).find(Boolean) ?? "입력이 올바르지 않습니다."),
  );

/** 결과가 문자열(오류)이면 응답으로, 아니면 JSON */
function respond<T extends object>(
  result:
    | T
    | "forbidden"
    | "not_found"
    | { invalid: Record<string, string | undefined> | string },
  notFound = plantNotFound,
  status = 200,
): Response {
  if (result === "forbidden") return forbidden();
  if (result === "not_found") return notFound();
  if ("invalid" in result)
    return invalid(result.invalid as Record<string, string> | string);
  return Response.json(result, { status });
}

/** 주소의 n번째 조각: /api/plant-profiles/{id} → 3 */
const seg = (request: Request, n: number) =>
  decodeURIComponent(new URL(request.url).pathname.split("/")[n] ?? "");

const json = (request: Request) => request.json().catch(() => null);

export const adminHandlers = [
  /** 발전소 목록·검색 (PLNT-001): ?businessId=&q=&province= */
  http.get(
    "*/api/plant-profiles",
    withAuth(({ request }, me) => {
      const p = new URL(request.url).searchParams;
      const list = admin.plantProfiles(me, {
        businessId: p.get("businessId") ?? "",
        q: p.get("q") ?? "",
        province: p.get("province") ?? "",
      });
      return list === "forbidden" ? forbidden() : Response.json(list);
    }),
  ),

  /** 발전소 상세 (PLNT-002) */
  http.get(
    "*/api/plant-profiles/:plantId",
    withAuth(({ request }, me) =>
      respond(admin.plantProfile(me, seg(request, 3))),
    ),
  ),

  /** 발전소 등록 (PLNT-003): ?businessId= */
  http.post(
    "*/api/plant-profiles",
    withAuth(async ({ request }, me) =>
      respond(
        admin.createPlant(
          me,
          new URL(request.url).searchParams.get("businessId") ?? "",
          await json(request),
        ),
        plantNotFound,
        201,
      ),
    ),
  ),

  /** 발전소 수정 (PLNT-003) */
  http.put(
    "*/api/plant-profiles/:plantId",
    withAuth(async ({ request }, me) =>
      respond(admin.updatePlant(me, seg(request, 3), await json(request))),
    ),
  ),

  /** 설비 목록·검색 (DEV-003): ?plantId=&type=&link= */
  http.get(
    "*/api/devices",
    withAuth(({ request }, me) => {
      const p = new URL(request.url).searchParams;
      const type = p.get("type");
      const link = p.get("link");
      const query: DeviceQuery = {
        plantId: p.get("plantId") ?? "",
        type: DEVICE_TYPES.includes(type as DeviceType)
          ? (type as DeviceType)
          : "",
        link: link === "linked" || link === "unlinked" ? link : "",
      };
      const list = admin.devices(me, query);
      if (list === "forbidden") return forbidden();
      if (list === "not_found") return plantNotFound();
      return Response.json(list);
    }),
  ),

  /** 설비 등록 (DEV-001) */
  http.post(
    "*/api/devices",
    withAuth(async ({ request }, me) =>
      respond(admin.createDevice(me, await json(request)), deviceNotFound, 201),
    ),
  ),

  /** 발전소에 설비 연결 (DEV-002): { plantId } */
  http.post(
    "*/api/devices/:deviceId/link",
    withAuth(async ({ request }, me) => {
      const body = (await json(request)) as { plantId?: string } | null;
      const result = admin.linkDevice(me, seg(request, 3), body?.plantId ?? "");
      if (result === "linked")
        return errorResponse(
          409,
          "ALREADY_LINKED",
          "다른 발전소에 연결된 설비입니다. 먼저 연결을 해제하세요.",
        );
      return respond(result, deviceNotFound);
    }),
  ),

  /** 설비 연결 해제 (DEV-002) */
  http.post(
    "*/api/devices/:deviceId/unlink",
    withAuth(({ request }, me) =>
      respond(admin.unlinkDevice(me, seg(request, 3)), deviceNotFound),
    ),
  ),

  /** MLPE 구성 편집용 조회 (EDIT-002). MLPE가 없으면 404 MLPE_NOT_FOUND */
  http.get(
    "*/api/mlpe/plants/:plantId/config",
    withAuth(({ request }, me) => {
      const result = admin.mlpeConfig(me, seg(request, 4));
      if (result === "none")
        return errorResponse(
          404,
          "MLPE_NOT_FOUND",
          "MLPE가 설치되지 않은 발전소입니다.",
        );
      return respond(result);
    }),
  ),

  /** MLPE 구성 저장 (EDIT-002): { zones, strings } */
  http.put(
    "*/api/mlpe/plants/:plantId/config",
    withAuth(async ({ request }, me) =>
      respond(admin.saveMlpe(me, seg(request, 4), await json(request))),
    ),
  ),
];
