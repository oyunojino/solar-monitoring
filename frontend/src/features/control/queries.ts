"use client";

import { type QueryClient, useQuery } from "@tanstack/react-query";
import { getControlRequest, getPlantControl } from "@/api/controls";
import { useBusinessQuery } from "@/features/business";

/** 제어 화면 갱신 주기(1분) */
export const CONTROL_REFRESH_MS = 60_000;
/** 처리 중인 제어 요청의 상태 확인 주기 */
export const CONTROL_POLL_MS = 1000;

export const usePlantControl = (plantId: string | undefined) =>
  useBusinessQuery(
    ["plants", plantId, "control"],
    () => getPlantControl(plantId!),
    {
      enabled: plantId !== undefined,
      refetchInterval: CONTROL_REFRESH_MS,
    },
  );

/** 처리 중인 요청을 결과가 나올 때까지 1초마다 확인한다. */
export const useControlRequest = (id: string | null) =>
  useQuery({
    queryKey: ["controls", "request", id],
    queryFn: () => getControlRequest(id!),
    enabled: id !== null,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === undefined ||
        status === "requested" ||
        status === "sending"
        ? CONTROL_POLL_MS
        : false;
    },
  });

/**
 * 제어·기동정지·IV 스캔 결과가 나오면 다시 받을 조회:
 * 제어 화면(현황·추이), 실시간 모니터링·대시보드(정지 표시), 제어 이력, 스트링 IV 곡선
 */
export const invalidateControl = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey: k }) =>
      k[0] === "iv-strings" ||
      (k[0] === "business" &&
        ((k[2] === "plants" && (k[4] === "control" || k[4] === "realtime")) ||
          k[2] === "controls" ||
          k[2] === "dashboard")),
  });
