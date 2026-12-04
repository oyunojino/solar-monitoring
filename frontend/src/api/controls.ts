import { api } from "./client";
import { toQuery } from "./query";
import type {
  ControlListQuery,
  ControlRecord,
  ControlRequest,
  ControlRequestBody,
  Page,
  PlantControl,
} from "./types";

/** 제어 이력 (HIS-001). 관리자·운영자만 */
export const getControls = (query: ControlListQuery) =>
  api.get<Page<ControlRecord>>(`/api/controls?${toQuery(query)}`);

/** 제어 요청자 목록(조회 조건용) */
export const getControlRequesters = () =>
  api.get<{ id: string; name: string }[]>("/api/controls/requesters");

/** 발전소 제어 화면 (CTL-003 ~ 007) */
export const getPlantControl = (plantId: string) =>
  api.get<PlantControl>(`/api/plants/${encodeURIComponent(plantId)}/control`);

/** 인버터 제어 요청 (CTL-006) */
export const requestControl = (body: ControlRequestBody) =>
  api.post<ControlRequest>("/api/controls", body);

/** 제어 요청 진행 상태 */
export const getControlRequest = (id: string) =>
  api.get<ControlRequest>(`/api/controls/${encodeURIComponent(id)}`);
