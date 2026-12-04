"use client";

import type { Alarm } from "@/api/types";
import { type Column, DataTable, StatusBadge } from "@/components/ui";
import {
  ALARM_LEVEL_LABEL,
  ALARM_LEVEL_TONE,
  ALARM_TYPE_LABEL,
} from "@/features/alarm/rules";
import { alarmTarget, formatEventTime } from "./labels";

/** 알람 이력 표 (HIS-001) */
type AlarmTableProps = {
  alarms: readonly Alarm[];
  now: Date;
  /** 확인·조치할 알람 선택(관리자·운영자) */
  selection?: { selectedId: string | null; onSelect: (alarm: Alarm) => void };
};

export function AlarmTable({ alarms, now, selection }: AlarmTableProps) {
  const columns: Column<Alarm>[] = [
    {
      key: "at",
      header: "발생 시각",
      align: "left",
      cell: (a) => formatEventTime(a.occurredAt, now),
    },
    {
      key: "level",
      header: "등급",
      align: "left",
      cell: (a) => (
        <StatusBadge tone={ALARM_LEVEL_TONE[a.level]}>
          {ALARM_LEVEL_LABEL[a.level]}
        </StatusBadge>
      ),
    },
    { key: "plant", header: "발전소", align: "left", cell: (a) => a.plantName },
    {
      key: "type",
      header: "유형",
      align: "left",
      cell: (a) => ALARM_TYPE_LABEL[a.type],
    },
    { key: "target", header: "대상·내용", align: "left", cell: alarmTarget },
    {
      key: "ack",
      header: "확인",
      align: "left",
      cell: (a) =>
        a.acknowledged ? "확인" : <b className="text-tx">미확인</b>,
    },
  ];
  return (
    <DataTable
      caption="알람 이력"
      columns={columns}
      rows={alarms}
      rowKey={(a) => a.id}
      height="tall"
      empty="조건에 맞는 알람이 없습니다."
      selection={
        selection && {
          selectedKey: selection.selectedId,
          onSelect: selection.onSelect,
          label: (a) =>
            `${formatEventTime(a.occurredAt, now)} ${a.plantName} ${ALARM_TYPE_LABEL[a.type]} ${a.acknowledged ? "확인" : "미확인"}`,
        }
      }
    />
  );
}
