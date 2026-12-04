import type { MlpeLayout, MlpePlant } from "@/api/types";
import { isPeriodUnit, type PeriodUnit } from "@/domain/monitoring/period";
import {
  clampDate,
  parseInstalledOn,
} from "@/features/plant-history/conditions";
import type { MlpeTab } from "./view";

/** MLPE 화면 조건. 주소(?tab=&plant=&unit=&date=&string=&module=)에 둔다. */
export type MlpeParams = {
  tab: MlpeTab;
  plantId: string;
  unit: PeriodUnit;
  /** 이력 조회 날짜(일간 "2026-12-02", 월간 "2026-12", 년간 "2026") */
  date: string;
  /** 0이면 전체 스트링 */
  stringNo: number;
  /** 고른 모듈. 없거나 구성에 없으면 첫 모듈 */
  moduleId: string;
};

/** 주소 값을 조건으로. 볼 수 있는 MLPE 발전소가 없으면 null */
export function parseMlpeParams(
  search: URLSearchParams,
  plants: readonly MlpePlant[],
  now: Date,
): MlpeParams | null {
  const plant = plants.find((p) => p.id === search.get("plant")) ?? plants[0];
  if (!plant) return null;
  const unitParam = search.get("unit");
  const unit = isPeriodUnit(unitParam) ? unitParam : "day";
  const stringNo = Math.floor(Number(search.get("string")));
  return {
    tab: search.get("tab") === "history" ? "history" : "realtime",
    plantId: plant.id,
    unit,
    date: clampDate(
      unit,
      search.get("date"),
      parseInstalledOn(plant.installedOn),
      now,
    ),
    stringNo: stringNo > 0 ? stringNo : 0,
    moduleId: search.get("module") ?? "",
  };
}

/** 구성에 맞춘다: 없는 스트링은 전체, 없는 모듈은 첫 모듈 */
export function fitLayout(
  p: MlpeParams,
  layout: MlpeLayout | undefined,
): MlpeParams {
  if (!layout) return p;
  return {
    ...p,
    stringNo: p.stringNo <= layout.stringCount ? p.stringNo : 0,
    moduleId: layout.modules.some((m) => m.id === p.moduleId)
      ? p.moduleId
      : (layout.modules[0]?.id ?? ""),
  };
}

/** 주소 쿼리. 실시간 탭에는 조회 단위·날짜를 넣지 않는다. */
export function toMlpeSearch(p: MlpeParams): string {
  const s = new URLSearchParams({ tab: p.tab, plant: p.plantId });
  if (p.tab === "history") {
    s.set("unit", p.unit);
    s.set("date", p.date);
  }
  if (p.stringNo) s.set("string", String(p.stringNo));
  if (p.moduleId) s.set("module", p.moduleId);
  return s.toString();
}
