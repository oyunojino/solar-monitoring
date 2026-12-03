"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { businessQueryKey, useBusinessId } from "@/features/business";
import { formatClock } from "@/lib/format";

type RefreshBarProps = {
  /** 화면 데이터를 마지막으로 받은 시각(ms). 없으면 0 */
  dataUpdatedAt: number;
  /** 자동 갱신 주기(ms) */
  intervalMs: number;
};

/** 마지막 갱신 시각과 지금 갱신 버튼. 선택 사업자의 조회를 모두 다시 받는다. */
export function RefreshBar({ dataUpdatedAt, intervalMs }: RefreshBarProps) {
  const queryClient = useQueryClient();
  const businessId = useBusinessId();
  const fetching =
    useIsFetching({ queryKey: businessQueryKey(businessId) }) > 0;

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-mu">
      <span>
        마지막 갱신{" "}
        {dataUpdatedAt
          ? formatClock(new Date(dataUpdatedAt), { seconds: true })
          : "--"}
        {" · "}
        {intervalMs / 60_000}분마다 자동 갱신
      </span>
      <Button
        onClick={() =>
          queryClient.invalidateQueries({
            queryKey: businessQueryKey(businessId),
          })
        }
        disabled={fetching || !businessId}
        className="min-h-8 text-xs"
      >
        {fetching ? "갱신 중…" : "지금 갱신"}
      </Button>
    </div>
  );
}
