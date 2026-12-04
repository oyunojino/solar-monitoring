"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getAlarms } from "@/api/alarms";
import { getControlRequesters, getControls } from "@/api/controls";
import { useBusinessQuery } from "@/features/business";
import type { HistoryParams } from "./conditions";

const opt = <T extends string>(v: T | "") => (v === "" ? undefined : v);

export const useAlarmPage = (p: HistoryParams | null) =>
  useBusinessQuery(
    ["alarms", "list", p],
    (businessId) =>
      getAlarms({
        businessId,
        from: p!.from,
        to: p!.to,
        plantId: opt(p!.plantId),
        type: opt(p!.type),
        level: opt(p!.level),
        ack: opt(p!.ack),
        page: p!.page,
      }),
    { enabled: p?.tab === "alarm", placeholderData: keepPreviousData },
  );

export const useControlPage = (
  p: HistoryParams | null,
  query?: { inverterId?: string },
) =>
  useBusinessQuery(
    ["controls", "list", p, query?.inverterId],
    (businessId) =>
      getControls({
        businessId,
        from: p!.from,
        to: p!.to,
        plantId: opt(p!.plantId),
        inverterId: query?.inverterId,
        requesterId: opt(p!.requesterId),
        result: opt(p!.result),
        page: p!.page,
      }),
    { enabled: p?.tab === "control", placeholderData: keepPreviousData },
  );

export const useControlRequesters = (enabled: boolean) =>
  useQuery({
    queryKey: ["controls", "requesters"],
    queryFn: getControlRequesters,
    enabled,
    staleTime: Infinity,
  });
