import type { PlantProfile } from "@/api/types";

/** 오른쪽 탭. 설비 관리와 MLPE 구성 편집은 관리자만 */
export type AdminTab = "info" | "devices" | "mlpe";

export const ADMIN_TAB_LABEL: Record<AdminTab, string> = {
  info: "기본 정보·계약",
  devices: "설비 관리",
  mlpe: "MLPE 구성 편집",
};

export const tabsFor = (isAdmin: boolean): AdminTab[] =>
  isAdmin ? ["info", "devices", "mlpe"] : ["info"];

/** 발전소 관리 조건. 주소(?q=&province=&plant=&tab=)에 둔다. */
export type AdminParams = {
  q: string;
  province: string;
  /** 고른 발전소. 빈 문자열이면 목록의 첫 발전소 */
  plantId: string;
  tab: AdminTab;
};

export function parseAdminParams(
  search: URLSearchParams,
  isAdmin: boolean,
): AdminParams {
  const tab = search.get("tab") as AdminTab;
  return {
    q: search.get("q")?.trim() ?? "",
    province: search.get("province") ?? "",
    plantId: search.get("plant") ?? "",
    tab: tabsFor(isAdmin).includes(tab) ? tab : "info",
  };
}

/** 목록에 없는 발전소면 첫 발전소로(목록이 비면 빈 문자열) */
export const fitPlant = (
  p: AdminParams,
  items: readonly PlantProfile[],
): AdminParams => ({
  ...p,
  plantId: items.some((i) => i.id === p.plantId)
    ? p.plantId
    : (items[0]?.id ?? ""),
});

export function toAdminSearch(p: AdminParams): string {
  const s = new URLSearchParams();
  if (p.q) s.set("q", p.q);
  if (p.province) s.set("province", p.province);
  if (p.plantId) s.set("plant", p.plantId);
  if (p.tab !== "info") s.set("tab", p.tab);
  return s.toString();
}
