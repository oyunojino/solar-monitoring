import { http } from "msw";
import type { ControlListQuery, ControlResult } from "@/api/types";
import { db } from "../data/db";
import { listError } from "./alarms";
import { forbidden, withAuth } from "./http";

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
];
