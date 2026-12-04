import { api } from "./client";
import { toQuery } from "./query";
import type {
  MlpeHistory,
  MlpeLayout,
  MlpePlant,
  MlpeRealtime,
  MlpeTrend,
  MlpeTrendUnit,
  PeriodUnit,
} from "./types";

const base = (plantId: string) =>
  `/api/mlpe/plants/${encodeURIComponent(plantId)}`;

/** MLPE 발전소 목록 */
export const getMlpePlants = (businessId: string) =>
  api.get<MlpePlant[]>(`/api/mlpe/plants?${toQuery({ businessId })}`);

/** 구역·행열·모듈·스트링 구성 */
export const getMlpeLayout = (plantId: string) =>
  api.get<MlpeLayout>(`${base(plantId)}/layout`);

/** 실시간 (MLPE-004, 005) */
export const getMlpeRealtime = (plantId: string) =>
  api.get<MlpeRealtime>(`${base(plantId)}/realtime`);

/** 이력 (MLPE-001, 002) */
export const getMlpeHistory = (
  plantId: string,
  unit: PeriodUnit,
  date: string,
) =>
  api.get<MlpeHistory>(`${base(plantId)}/history?${toQuery({ unit, date })}`);

/** 모듈 상세 추이 (MLPE-003, 006). 실시간은 date 없이 오늘 */
export const getMlpeTrend = (
  plantId: string,
  moduleId: string,
  unit: MlpeTrendUnit,
  date?: string,
) =>
  api.get<MlpeTrend>(
    `${base(plantId)}/modules/${encodeURIComponent(moduleId)}/trend?${toQuery({ unit, date })}`,
  );
