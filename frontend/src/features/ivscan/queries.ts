"use client";

import { useQuery } from "@tanstack/react-query";
import { getInverterStrings, getIvScan } from "@/api/ivscans";
import { isScanFinished } from "@/domain/control/ivscan";

/** IV 스캔 진행 확인 주기 */
export const SCAN_POLL_MS = 1000;

export const useIvScan = (id: string | null) =>
  useQuery({
    queryKey: ["iv-scan", id],
    queryFn: () => getIvScan(id!),
    enabled: id !== null,
    refetchInterval: (q) =>
      q.state.data && isScanFinished(q.state.data.status)
        ? false
        : SCAN_POLL_MS,
  });

export const useInverterStrings = (inverterId: string, enabled = true) =>
  useQuery({
    queryKey: ["iv-strings", inverterId],
    queryFn: () => getInverterStrings(inverterId),
    enabled,
  });
