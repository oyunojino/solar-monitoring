"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import type { InverterStrings, StringInfo } from "@/api/types";
import { cn, DataTable, EmptyState } from "@/components/ui";
import { formatIvCurrent, formatVoltage } from "@/lib/format";
import {
  axisMax,
  currentAt,
  CURVE_SLOTS,
  type CurvePick,
  curveSummary,
  defaultPicks,
  MAX_CURVES,
  togglePick,
} from "./curve";

const IvCurveChart = dynamic(() => import("@/components/charts/IvCurveChart"), {
  ssr: false,
  loading: () => <div className="h-[260px] max-sm:h-[220px]" />,
});

/** 범례 선 견본: 곡선과 같은 색·선 모양 */
function LineSample({ slot }: { slot: number }) {
  const s = CURVE_SLOTS[slot];
  return (
    <svg
      aria-hidden="true"
      width="28"
      height="8"
      className={cn("shrink-0", s.text)}
    >
      <line
        x1="1"
        y1="4"
        x2="27"
        y2="4"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray={s.dash === "solid" ? undefined : s.dash.join(" ")}
      />
    </svg>
  );
}

/** 스트링별 IV SCAN POINTS (IVS-008). 최대 4개를 겹쳐 본다. */
export function IvPoints({ data }: { data: InverterStrings }) {
  const [picks, setPicks] = useState<CurvePick[]>(() =>
    defaultPicks(data.strings),
  );
  const chosen = useMemo(
    () =>
      picks
        .map((p) => ({
          pick: p,
          info: data.strings.find((s) => s.no === p.no),
        }))
        .filter((x): x is { pick: CurvePick; info: StringInfo } => !!x.info),
    [picks, data.strings],
  );
  const curves = useMemo(
    () =>
      chosen.map(({ pick, info }) => ({
        name: info.name,
        points: info.points,
        color: CURVE_SLOTS[pick.slot].color,
        dash: CURVE_SLOTS[pick.slot].dash,
      })),
    [chosen],
  );
  const max = useMemo(() => axisMax(chosen.map((c) => c.info)), [chosen]);
  const tooltip = useCallback(
    (v: number) => [
      `${formatVoltage(v)} V`,
      ...chosen.map(({ info }) => {
        const i = currentAt(info.points, v);
        return `${info.name} · ${i === null ? "값 없음" : `${formatIvCurrent(i)} A`}`;
      }),
    ],
    [chosen],
  );
  const full = picks.length >= MAX_CURVES;
  const rows = chosen[0]?.info.points.map((_, k) => k) ?? [];

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2 text-xs text-mu">
          겹쳐 볼 스트링 (최대 {MAX_CURVES}개, {picks.length}개 선택)
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {data.strings.map((s) => {
            const on = picks.some((p) => p.no === s.no);
            return (
              <label
                key={s.no}
                className="flex min-h-8 items-center gap-1.5 text-sm"
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && full}
                  onChange={() => setPicks((p) => togglePick(p, s.no))}
                  className="size-4 accent-ac"
                />
                {s.name}
              </label>
            );
          })}
        </div>
      </fieldset>

      {chosen.length === 0 ? (
        <EmptyState>스트링을 하나 이상 고르세요.</EmptyState>
      ) : (
        <figure className="m-0 min-w-0">
          <div
            role="img"
            aria-label={curveSummary(chosen.map((c) => c.info))}
            className="overflow-hidden rounded-sm bg-sf2"
          >
            <IvCurveChart curves={curves} max={max} tooltip={tooltip} />
          </div>
          <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <ul aria-label="범례" className="contents">
              {chosen.map(({ pick, info }) => (
                <li key={info.no} className="inline-flex items-center gap-1.5">
                  <LineSample slot={pick.slot} />
                  <span>
                    {info.name}{" "}
                    <span className="text-mu">
                      ({CURVE_SLOTS[pick.slot].dashLabel})
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <span className="ml-auto text-mu">
              가로 전압 0~{max.v} V · 세로 전류 0~{max.i} A
            </span>
          </figcaption>
        </figure>
      )}

      {chosen.length > 0 && (
        <details>
          <summary className="cursor-pointer text-mu">표로 보기</summary>
          <div className="mt-2">
            <DataTable<number>
              caption="IV SCAN POINTS"
              columns={[
                { key: "k", header: "포인트", cell: (k) => k + 1 },
                ...chosen.flatMap(({ info }) => [
                  {
                    key: `${info.no}-v`,
                    header: `${info.name} 전압(V)`,
                    cell: (k: number) => formatVoltage(info.points[k]?.v),
                  },
                  {
                    key: `${info.no}-i`,
                    header: `${info.name} 전류(A)`,
                    cell: (k: number) => formatIvCurrent(info.points[k]?.i),
                  },
                ]),
              ]}
              rows={rows}
              rowKey={(k) => String(k)}
              height="short"
            />
          </div>
        </details>
      )}
    </div>
  );
}

/** 스트링 정보 (IVS-007) */
export function StringTable({ data }: { data: InverterStrings }) {
  return (
    <DataTable<StringInfo>
      caption="스트링 정보"
      columns={[
        { key: "no", header: "전체 번호", align: "left", cell: (s) => s.no },
        {
          key: "name",
          header: "스트링 번호",
          align: "left",
          cell: (s) => s.name,
        },
        { key: "count", header: "포인트 수", cell: (s) => s.points.length },
      ]}
      rows={data.strings}
      rowKey={(s) => s.no}
      height="normal"
    />
  );
}
