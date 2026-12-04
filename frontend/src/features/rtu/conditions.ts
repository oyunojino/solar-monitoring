import type { Rtu } from "@/api/types";
import { clampLogRange, type RtuLogResult } from "@/domain/equipment/rtu";

/** RTU 화면 조건. 주소(?rtu=&from=&to=&result=&page=)에 둔다. */
export type RtuParams = {
  /** 빈 문자열이면 목록 첫 RTU */
  rtuId: string;
  from: string;
  to: string;
  result: RtuLogResult | "";
  page: number;
};

export function parseRtuParams(search: URLSearchParams, now: Date): RtuParams {
  const result = search.get("result");
  const page = Math.floor(Number(search.get("page")));
  return {
    rtuId: search.get("rtu") ?? "",
    ...clampLogRange(search.get("from"), search.get("to"), now),
    result:
      result === "success" || result === "failure" || result === "duplicate"
        ? result
        : "",
    page: page > 1 ? page : 1,
  };
}

/** 주소 쿼리. 빈 조건과 1페이지는 뺀다. */
export function toRtuSearch(p: RtuParams): string {
  const s = new URLSearchParams();
  if (p.rtuId) s.set("rtu", p.rtuId);
  s.set("from", p.from);
  s.set("to", p.to);
  if (p.result) s.set("result", p.result);
  if (p.page > 1) s.set("page", String(p.page));
  return s.toString();
}

/** 주소의 RTU가 목록에 없으면(사업자 변경, 권한 밖) 첫 RTU */
export const resolveRtu = (list: readonly Rtu[], id: string) =>
  list.find((r) => r.id === id) ?? list[0];
