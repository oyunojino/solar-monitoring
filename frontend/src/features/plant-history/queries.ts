"use client";

import { getPlantHistory } from "@/api/plants";
import { useBusinessQuery } from "@/features/business";
import type { HistoryConditions } from "./conditions";

export const usePlantHistory = (c: HistoryConditions | null) =>
  useBusinessQuery(
    ["plants", c?.plantId, "history", c?.unit, c?.date],
    () => getPlantHistory(c!.plantId, c!.unit, c!.date),
    { enabled: c !== null },
  );
