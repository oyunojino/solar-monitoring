"use client";

import type { ControlRecord } from "@/api/types";
import { type Column, DataTable, StatusBadge } from "@/components/ui";
import {
  CONTROL_ITEM_LABEL,
  CONTROL_RESULT,
  formatEventTime,
  formatSetting,
} from "./labels";

type ControlTableProps = {
  records: readonly ControlRecord[];
  now: Date;
  /** 한 인버터의 이력(제어·IV 스캔 화면)이면 대상 칸을 뺀다. */
  hideTarget?: boolean;
  height?: "short" | "normal" | "tall";
};

/** 제어 이력 표 (HIS-001). 이력 화면과 제어·IV 스캔 화면에서 함께 쓴다. */
export function ControlTable({
  records,
  now,
  hideTarget = false,
  height = "tall",
}: ControlTableProps) {
  const columns: Column<ControlRecord>[] = [
    {
      key: "at",
      header: "요청 시각",
      align: "left",
      cell: (c) => formatEventTime(c.requestedAt, now),
    },
    {
      key: "requester",
      header: "요청자",
      align: "left",
      cell: (c) => c.requester.name,
    },
    ...(hideTarget
      ? []
      : [
          {
            key: "target",
            header: "대상",
            align: "left" as const,
            cell: (c: ControlRecord) => `${c.plantName} ${c.inverterName}`,
          },
        ]),
    {
      key: "item",
      header: "항목",
      align: "left",
      cell: (c) => CONTROL_ITEM_LABEL[c.item],
    },
    { key: "setting", header: "설정값", cell: (c) => formatSetting(c.setting) },
    {
      key: "result",
      header: "결과",
      align: "left",
      cell: (c) => (
        <StatusBadge tone={CONTROL_RESULT[c.result].tone}>
          {CONTROL_RESULT[c.result].label}
        </StatusBadge>
      ),
    },
  ];
  return (
    <DataTable
      caption="제어 이력"
      columns={columns}
      rows={records}
      rowKey={(c) => c.id}
      height={height}
      empty="조건에 맞는 제어 이력이 없습니다."
    />
  );
}
