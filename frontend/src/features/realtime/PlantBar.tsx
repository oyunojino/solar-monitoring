"use client";

import type { PlantListItem, PlantRealtime } from "@/api/types";
import { Select } from "@/components/ui";
import { formatClock, formatKw, formatNumber } from "@/lib/format";

type PlantBarProps = {
  plants: readonly PlantListItem[];
  selectedId: string;
  onSelect: (plantId: string) => void;
  /** 위치·날씨·마지막 업데이트. 실시간 모니터링과 발전소 제어가 함께 쓴다. */
  realtime: PlantSummary | undefined;
};

type PlantSummary = Pick<PlantRealtime, "plant" | "weather" | "updatedAt">;

function locationWeather(rt: PlantSummary): string {
  const parts = [rt.plant.region];
  if (rt.weather) {
    parts.push(
      rt.weather.condition,
      `${formatNumber(rt.weather.temperatureC, 1)} ℃`,
      `강수확률 ${formatNumber(rt.weather.precipitationProbability, 0)} %`,
    );
  } else {
    parts.push("날씨 정보 없음");
  }
  return parts.join(" · ");
}

/** 발전소 선택, 위치·날씨, 마지막 업데이트 (MON-004, MON-005, CTL-003) */
export function PlantBar({
  plants,
  selectedId,
  onSelect,
  realtime,
}: PlantBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Select
        aria-label="발전소 선택"
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        className="font-bold"
      >
        {plants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {formatKw(p.capacityKw)} kW
          </option>
        ))}
      </Select>
      {realtime && <span className="text-mu">{locationWeather(realtime)}</span>}
      <span className="ml-auto text-mu max-sm:ml-0">
        마지막 업데이트{" "}
        <b className="text-tx">
          {realtime?.updatedAt
            ? formatClock(realtime.updatedAt, { seconds: true })
            : "--"}
        </b>
      </span>
    </div>
  );
}
