import { api } from "./client";
import { toQuery } from "./query";
import type {
  Page,
  PlantPoints,
  PointQuery,
  Rtu,
  RtuLog,
  RtuLogQuery,
} from "./types";

/** 설비 포인트 (PNT-001) */
export const getPoints = ({ plantId, deviceId, status, q }: PointQuery) =>
  api.get<PlantPoints>(
    `/api/points?${toQuery({ plantId, deviceId, status, q })}`,
  );

/** RTU 목록 (RTU-001) */
export const getRtus = (businessId: string) =>
  api.get<Rtu[]>(`/api/rtus?${toQuery({ businessId })}`);

/** RTU 통신 로그 (RTU-002). 응답의 from/to는 서버가 맞춘 기간 */
export const getRtuLogs = (rtuId: string, query: RtuLogQuery) =>
  api.get<Page<RtuLog> & { from: string; to: string }>(
    `/api/rtus/${encodeURIComponent(rtuId)}/logs?${toQuery(query)}`,
  );
