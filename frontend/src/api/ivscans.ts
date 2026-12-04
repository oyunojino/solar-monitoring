import { api } from "./client";
import type { InverterStrings, IvScan } from "./types";

/** IV 스캔 요청 (IVS-006) */
export const requestIvScan = (inverterId: string) =>
  api.post<IvScan>("/api/iv-scans", { inverterId });

/** IV 스캔 진행 상태 */
export const getIvScan = (id: string) =>
  api.get<IvScan>(`/api/iv-scans/${encodeURIComponent(id)}`);

/** 스트링 정보와 마지막 스캔 IV 포인트 (IVS-007, 008) */
export const getInverterStrings = (inverterId: string) =>
  api.get<InverterStrings>(
    `/api/inverters/${encodeURIComponent(inverterId)}/strings`,
  );
