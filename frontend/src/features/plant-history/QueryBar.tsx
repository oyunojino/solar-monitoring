"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import type { PlantListItem } from "@/api/types";
import { Button, cn, Input, Select } from "@/components/ui";
import {
  PERIOD_UNIT_LABEL,
  PERIOD_UNITS,
  periodKey,
  type PeriodUnit,
} from "@/domain/monitoring/period";
import { formatKw } from "@/lib/format";
import {
  clampDate,
  convertDate,
  type HistoryConditions,
  monthOptions,
  parseInstalledOn,
  yearOptions,
} from "./conditions";

type QueryBarProps = {
  plants: readonly PlantListItem[];
  /** 적용된 조건. 바뀌면 이 컴포넌트를 key로 다시 만든다. */
  applied: HistoryConditions;
  now: Date;
  onSubmit: (conditions: HistoryConditions) => void;
  /** 조회 버튼 옆에 둘 버튼(엑셀 다운로드) */
  actions?: ReactNode;
};

/** 조회 조건: 발전소, 조회 단위, 조회 날짜 (PMON-001). [조회]를 눌러야 반영된다. */
export function QueryBar({
  plants,
  applied,
  now,
  onSubmit,
  actions,
}: QueryBarProps) {
  const [draft, setDraft] = useState(applied);
  const plant = plants.find((p) => p.id === draft.plantId)!;
  const installedOn = parseInstalledOn(plant.installedOn);

  const changePlant = (plantId: string) => {
    const next = plants.find((p) => p.id === plantId)!;
    setDraft((d) => ({
      ...d,
      plantId,
      date: clampDate(d.unit, d.date, parseInstalledOn(next.installedOn), now),
    }));
  };
  const changeUnit = (unit: PeriodUnit) =>
    setDraft((d) => ({
      ...d,
      unit,
      date: convertDate(d.unit, d.date, unit, installedOn, now),
    }));
  const changeDate = (date: string) => setDraft((d) => ({ ...d, date }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...draft,
      date: clampDate(draft.unit, draft.date, installedOn, now),
    });
  };

  return (
    <form
      aria-label="조회 조건"
      onSubmit={submit}
      className="flex flex-wrap items-center gap-3 rounded-[10px] bg-sf px-6 py-[18px] max-sm:px-4"
    >
      <Select
        aria-label="발전소 선택"
        value={draft.plantId}
        onChange={(e) => changePlant(e.target.value)}
        className="font-bold max-sm:w-full"
      >
        {plants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {formatKw(p.capacityKw)} kW
          </option>
        ))}
      </Select>
      <div
        role="group"
        aria-label="조회 단위"
        className="flex rounded-md border border-ln"
      >
        {PERIOD_UNITS.map((unit) => (
          <button
            key={unit}
            type="button"
            aria-pressed={draft.unit === unit}
            onClick={() => changeUnit(unit)}
            className={cn(
              "min-h-9 px-4 first:rounded-l-md last:rounded-r-md",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac",
              draft.unit === unit
                ? "bg-ac font-semibold text-onac"
                : "text-mu hover:text-tx",
            )}
          >
            {PERIOD_UNIT_LABEL[unit]}
          </button>
        ))}
      </div>
      <DateField
        unit={draft.unit}
        value={draft.date}
        onChange={changeDate}
        installedOn={installedOn}
        now={now}
      />
      <Button type="submit" variant="primary">
        조회
      </Button>
      {actions && (
        <div className="ml-auto flex gap-2 max-sm:ml-0">{actions}</div>
      )}
    </form>
  );
}

type DateFieldProps = {
  unit: PeriodUnit;
  value: string;
  onChange: (value: string) => void;
  installedOn: Date;
  now: Date;
};

/** 일간은 날짜 입력, 월간은 연도·월 선택, 년간은 연도 선택. 범위는 설치일부터 오늘까지 */
export function DateField({
  unit,
  value,
  onChange,
  installedOn,
  now,
}: DateFieldProps) {
  if (unit === "day") {
    return (
      <Input
        type="date"
        aria-label="조회 날짜"
        value={value}
        min={periodKey("day", installedOn)}
        max={periodKey("day", now)}
        required
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  const [year, month] = value.split("-").map(Number);
  const years = yearOptions(installedOn, now);
  const yearSelect = (
    <Select
      aria-label="조회 연도"
      value={year}
      onChange={(e) => {
        const y = Number(e.target.value);
        if (unit === "year") return onChange(String(y));
        const months = monthOptions(y, installedOn, now);
        const m = months.includes(month)
          ? month
          : month > months.at(-1)!
            ? months.at(-1)!
            : months[0];
        onChange(`${y}-${String(m).padStart(2, "0")}`);
      }}
    >
      {years.map((y) => (
        <option key={y} value={y}>
          {y}년
        </option>
      ))}
    </Select>
  );
  if (unit === "year") return yearSelect;

  return (
    <div className="flex gap-2">
      {yearSelect}
      <Select
        aria-label="조회 월"
        value={month}
        onChange={(e) => onChange(`${year}-${e.target.value.padStart(2, "0")}`)}
      >
        {monthOptions(year, installedOn, now).map((m) => (
          <option key={m} value={m}>
            {m}월
          </option>
        ))}
      </Select>
    </div>
  );
}
