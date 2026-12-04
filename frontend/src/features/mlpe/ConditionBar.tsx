"use client";

import type { MlpeLayout, MlpePlant } from "@/api/types";
import { Button, cn, Select } from "@/components/ui";
import { PERIOD_UNIT_LABEL, PERIOD_UNITS } from "@/domain/monitoring/period";
import {
  clampDate,
  convertDate,
  parseInstalledOn,
} from "@/features/plant-history/conditions";
import { DateField } from "@/features/plant-history/QueryBar";
import { formatKw } from "@/lib/format";
import type { MlpeParams } from "./conditions";

type ConditionBarProps = {
  plants: readonly MlpePlant[];
  params: MlpeParams;
  layout: MlpeLayout | undefined;
  now: Date;
  bars: boolean;
  onBarsChange: (bars: boolean) => void;
  onChange: (p: MlpeParams) => void;
};

/** 발전소, (이력) 조회 단위·날짜, 스트링 필터, 차트 표시 여부. 고르면 바로 반영한다. */
export function ConditionBar({
  plants,
  params,
  layout,
  now,
  bars,
  onBarsChange,
  onChange,
}: ConditionBarProps) {
  const plant = plants.find((p) => p.id === params.plantId)!;
  const installedOn = parseInstalledOn(plant.installedOn);

  return (
    <div
      role="group"
      aria-label="조회 조건"
      className="flex flex-wrap items-center gap-3 rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
    >
      <Select
        aria-label="발전소 선택"
        value={params.plantId}
        onChange={(e) => {
          const next = plants.find((p) => p.id === e.target.value)!;
          onChange({
            ...params,
            plantId: next.id,
            date: clampDate(
              params.unit,
              params.date,
              parseInstalledOn(next.installedOn),
              now,
            ),
            stringNo: 0,
            moduleId: "",
          });
        }}
        className="font-bold max-sm:w-full"
      >
        {plants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {formatKw(p.capacityKw)} kW
          </option>
        ))}
      </Select>
      {params.tab === "history" && (
        <>
          <div
            role="group"
            aria-label="조회 단위"
            className="flex rounded-md border border-ln"
          >
            {PERIOD_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                aria-pressed={params.unit === unit}
                onClick={() =>
                  onChange({
                    ...params,
                    unit,
                    date: convertDate(
                      params.unit,
                      params.date,
                      unit,
                      installedOn,
                      now,
                    ),
                  })
                }
                className={cn(
                  "min-h-9 px-4 first:rounded-l-md last:rounded-r-md",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac",
                  params.unit === unit
                    ? "bg-ac font-semibold text-onac"
                    : "text-mu hover:text-tx",
                )}
              >
                {PERIOD_UNIT_LABEL[unit]}
              </button>
            ))}
          </div>
          <DateField
            unit={params.unit}
            value={params.date}
            installedOn={installedOn}
            now={now}
            onChange={(date) => {
              // 입력 중인 날짜(빈 값 등)는 반영하지 않는다.
              if (
                date &&
                clampDate(params.unit, date, installedOn, now) === date
              )
                onChange({ ...params, date });
            }}
          />
        </>
      )}
      <Select
        aria-label="스트링"
        value={params.stringNo}
        onChange={(e) =>
          onChange({ ...params, stringNo: Number(e.target.value) })
        }
      >
        <option value={0}>전체 스트링</option>
        {Array.from({ length: layout?.stringCount ?? 0 }, (_, k) => (
          <option key={k + 1} value={k + 1}>
            스트링 {k + 1}
          </option>
        ))}
      </Select>
      <Button
        aria-pressed={bars}
        onClick={() => onBarsChange(!bars)}
        className="ml-auto max-sm:ml-0"
      >
        {bars ? "차트 숨기기" : "차트 표시"}
      </Button>
    </div>
  );
}
