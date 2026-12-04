import type { PointFilter, PointStatus } from "@/domain/equipment/points";
import { PLANT_PARAM } from "@/features/plant";

/** 주소의 포인트 조회 조건(?device=&status=&q=). 발전소는 ?plant=로 따로 고른다. */
export function parsePointFilter(search: URLSearchParams): PointFilter {
  const status = search.get("status");
  return {
    deviceId: search.get("device") ?? "",
    status:
      status === "normal" || status === "old" ? (status as PointStatus) : "",
    q: (search.get("q") ?? "").trim(),
  };
}

/** 조회 조건을 주소 쿼리로. 빈 조건은 뺀다. */
export function toPointSearch(plantId: string, f: PointFilter): string {
  const s = new URLSearchParams({ [PLANT_PARAM]: plantId });
  if (f.deviceId) s.set("device", f.deviceId);
  if (f.status) s.set("status", f.status);
  if (f.q.trim()) s.set("q", f.q.trim());
  return s.toString();
}
