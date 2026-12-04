import { api } from "./client";
import { toQuery } from "./query";
import type { ControlListQuery, ControlRecord, Page } from "./types";

/** 제어 이력 (HIS-001). 관리자·운영자만 */
export const getControls = (query: ControlListQuery) =>
  api.get<Page<ControlRecord>>(`/api/controls?${toQuery(query)}`);

/** 제어 요청자 목록(조회 조건용) */
export const getControlRequesters = () =>
  api.get<{ id: string; name: string }[]>("/api/controls/requesters");
