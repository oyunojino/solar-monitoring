import { getInjections, getSimulator } from "@/api/simulator";
import { useBusinessQuery } from "@/features/business";

/** 진행·종료 상태가 바뀌므로 자주 다시 받는다. */
export const SIMULATOR_REFRESH_MS = 15_000;

export const useSimulator = () =>
  useBusinessQuery(["simulator"], getSimulator, {
    refetchInterval: SIMULATOR_REFRESH_MS,
  });

export const useInjections = () =>
  useBusinessQuery(["simulator", "injections"], getInjections, {
    refetchInterval: SIMULATOR_REFRESH_MS,
  });
