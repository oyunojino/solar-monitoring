import type { QueryClient } from "@tanstack/react-query";

/**
 * 알람이 생기거나 확인되면 다시 받을 조회:
 * 미확인 건수·최근 알람·알람 이력, 대시보드, 실시간 모니터링(인버터 상태)
 */
export const invalidateAlarms = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey: k }) =>
      k[0] === "business" &&
      (k[2] === "alarms" ||
        k[2] === "dashboard" ||
        (k[2] === "plants" && k[4] === "realtime")),
  });
