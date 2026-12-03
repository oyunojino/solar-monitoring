"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { businessQueryKey, useBusinessId } from "@/features/business";
import { formatClock } from "@/lib/format";
import { DASHBOARD_REFRESH_MS, useDashboardPlants } from "./queries";

/** 마지막 갱신 시각과 지금 갱신 버튼. 자동 갱신은 1분마다 한다. */
export function RefreshBar() {
  const queryClient = useQueryClient();
  const businessId = useBusinessId();
  const { dataUpdatedAt } = useDashboardPlants();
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
        {DASHBOARD_REFRESH_MS / 60_000}분마다 자동 갱신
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
