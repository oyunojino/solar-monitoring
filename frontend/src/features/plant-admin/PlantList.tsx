"use client";

import { type FormEvent, useState } from "react";
import type { PlantProfile } from "@/api/types";
import { Button, DataTable, Input, Panel, Select } from "@/components/ui";
import { formatKw } from "@/lib/format";

type PlantListProps = {
  items: readonly PlantProfile[];
  provinces: readonly string[];
  q: string;
  province: string;
  selectedId: string;
  isAdmin: boolean;
  onSearch: (q: string, province: string) => void;
  onSelect: (plantId: string) => void;
  onCreate: () => void;
};

/** 발전소 목록·검색 (PLNT-001). 이름·지역은 [조회]로 반영한다. */
export function PlantList({
  items,
  provinces,
  q,
  province,
  selectedId,
  isAdmin,
  onSearch,
  onSelect,
  onCreate,
}: PlantListProps) {
  const [text, setText] = useState(q);
  const [area, setArea] = useState(province);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(text.trim(), area);
  };
  return (
    <Panel
      title="발전소 목록"
      actions={
        isAdmin && (
          <Button variant="primary" onClick={onCreate}>
            발전소 등록
          </Button>
        )
      }
    >
      <form
        role="search"
        aria-label="발전소 검색"
        onSubmit={submit}
        className="mb-3 flex flex-wrap gap-2"
      >
        <Input
          aria-label="발전소명 검색"
          placeholder="발전소명"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 basis-40"
        />
        <Select
          aria-label="지역"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        >
          <option value="">전체 지역</option>
          {provinces.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
        <Button type="submit">조회</Button>
      </form>
      <DataTable<PlantProfile>
        caption="발전소 목록"
        columns={[
          {
            key: "name",
            header: "발전소명",
            align: "left",
            cell: (p) => p.name,
          },
          {
            key: "region",
            header: "위치",
            align: "left",
            cell: (p) => p.region,
          },
          {
            key: "capacity",
            header: "설비용량 (kW)",
            cell: (p) => formatKw(p.capacityKw),
          },
        ]}
        rows={items}
        rowKey={(p) => p.id}
        height="normal"
        empty="조건에 맞는 발전소가 없습니다."
        selection={{
          selectedKey: selectedId,
          onSelect: (p) => onSelect(p.id),
          label: (p) => p.name,
        }}
      />
    </Panel>
  );
}
