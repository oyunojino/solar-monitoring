"use client";

import { getRtuLogs, getRtus } from "@/api/equipment";
import { useBusinessQuery } from "@/features/business";
import type { RtuParams } from "./conditions";

/** RTU 목록 갱신 주기(1분) */
export const RTU_REFRESH_MS = 60_000;

export const useRtus = () =>
  useBusinessQuery(["rtus"], (businessId) => getRtus(businessId), {
    refetchInterval: RTU_REFRESH_MS,
  });

export const useRtuLogs = (rtuId: string | undefined, p: RtuParams) =>
  useBusinessQuery(
    ["rtus", rtuId, "logs", p.from, p.to, p.result, p.page],
    () =>
      getRtuLogs(rtuId!, {
        from: p.from,
        to: p.to,
        result: p.result,
        page: p.page,
      }),
    { enabled: rtuId !== undefined, placeholderData: (prev) => prev },
  );
