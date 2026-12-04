"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "@/api/client";
import { getMlpeConfig, saveMlpeConfig } from "@/api/plantAdmin";
import type { MlpeLayout, PlantProfile } from "@/api/types";
import {
  Button,
  cn,
  EmptyState,
  ErrorState,
  Input,
  Loading,
} from "@/components/ui";
import {
  appendCell,
  type Cell,
  cellKey,
  draftOf,
  extendPath,
  hasCell,
  type MlpeDraft,
  NEW_ZONE_SIZE,
  nextZoneId,
  nextZoneName,
  removeCell,
  ZONE_MAX_COLS,
  ZONE_MAX_ROWS,
  zoneEditError,
  zoneNameError,
} from "@/domain/mlpe/edit";
import { formatNumber } from "@/lib/format";
import { FormField } from "./FormField";
import { useInvalidateAll } from "./queries";
import { type EditMethod, StringGrid, stringSwatch } from "./StringGrid";

const DEFAULT_RATED_W = 550;

/** 구역 입력(행·열은 입력 중인 글자 그대로) */
type ZoneForm = { name: string; rows: string; cols: string };

const sizeOf = (text: string, max: number) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};
/** 행·열 범위 오류 */
const sizeError = (f: ZoneForm) =>
  sizeOf(f.rows, ZONE_MAX_ROWS) === null
    ? `행은 1~${ZONE_MAX_ROWS} 사이 정수로 입력하세요.`
    : sizeOf(f.cols, ZONE_MAX_COLS) === null
      ? `열은 1~${ZONE_MAX_COLS} 사이 정수로 입력하세요.`
      : "";
const formOf = (z: { name: string; rows: number; cols: number }): ZoneForm => ({
  name: z.name,
  rows: String(z.rows),
  cols: String(z.cols),
});
type Mode =
  | { kind: "idle" }
  | ({ kind: "addZone" } & ZoneForm)
  | ({ kind: "editZone" } & ZoneForm)
  | {
      kind: "string";
      /** 고치는 스트링의 위치. 새 스트링이면 -1 */
      index: number;
      path: Cell[];
      method: EditMethod;
      /** 처음부터 잇는 중(새 스트링, 초기화): 연결 방식을 고를 수 있다 */
      fresh: boolean;
      reset: boolean;
    };

type Notice = { ok: boolean; message: string };

const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : "저장하지 못했습니다. 다시 시도하세요.";

/** 구역 이름·행·열 입력 */
function ZoneFields({
  form,
  error,
  onChange,
}: {
  form: ZoneForm;
  error: string;
  onChange: (f: ZoneForm) => void;
}) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <FormField label="구역명" className="w-40">
        {(p) => (
          <Input
            {...p}
            value={form.name}
            maxLength={20}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
          />
        )}
      </FormField>
      <FormField label={`행 (1~${ZONE_MAX_ROWS})`} className="w-24">
        {(p) => (
          <Input
            {...p}
            type="number"
            min={1}
            max={ZONE_MAX_ROWS}
            value={form.rows}
            onChange={(e) =>
              onChange({
                ...form,
                rows: e.target.value,
              })
            }
          />
        )}
      </FormField>
      <FormField label={`열 (1~${ZONE_MAX_COLS})`} className="w-24">
        {(p) => (
          <Input
            {...p}
            type="number"
            min={1}
            max={ZONE_MAX_COLS}
            value={form.cols}
            onChange={(e) =>
              onChange({
                ...form,
                cols: e.target.value,
              })
            }
          />
        )}
      </FormField>
      {error && (
        <p role="alert" className="basis-full text-sm text-cr">
          ! {error}
        </p>
      )}
    </div>
  );
}

function Editor({
  plant,
  saved,
}: {
  plant: PlantProfile;
  saved: MlpeLayout | null;
}) {
  const invalidate = useInvalidateAll();
  const [layout, setLayout] = useState(saved);
  const [draft, setDraft] = useState<MlpeDraft>(() =>
    saved ? draftOf(saved.zones, saved.modules) : { zones: [], strings: [] },
  );
  const [zi, setZi] = useState(0);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const ratedW = layout?.ratedW ?? DEFAULT_RATED_W;

  const save = async (
    next: MlpeDraft,
    message: string,
    after?: (d: MlpeDraft) => void,
  ) => {
    setSaving(true);
    try {
      const result = await saveMlpeConfig(plant.id, next);
      const d = draftOf(result.zones, result.modules);
      setLayout(result);
      setDraft(d);
      setMode({ kind: "idle" });
      setNotice({ ok: true, message });
      after?.(d);
      await invalidate();
    } catch (err) {
      setNotice({ ok: false, message: errorText(err) });
    } finally {
      setSaving(false);
    }
  };

  const startZone = () =>
    setMode({
      kind: "addZone",
      ...formOf({ name: nextZoneName(draft.zones), ...NEW_ZONE_SIZE }),
    });

  /* ---------- MLPE 없음 ---------- */
  if (!draft.zones.length && mode.kind !== "addZone") {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="text-mu">MLPE가 설치되지 않은 발전소입니다.</p>
        <Button variant="primary" onClick={startZone}>
          MLPE 구성 시작
        </Button>
        {notice && !notice.ok && (
          <p role="alert" className="text-sm text-cr">
            ! {notice.message}
          </p>
        )}
      </div>
    );
  }

  const zone = draft.zones[Math.min(zi, draft.zones.length - 1)];
  const editingZone = mode.kind === "editZone";
  const editingString = mode.kind === "string" ? mode : null;
  const busy = mode.kind !== "idle" || saving;

  // 편집 중인 스트링을 반영한 이 구역 스트링(번호는 전체에서의 순서)
  const chains = draft.strings.map((s) => ({
    zoneId: s.zoneId,
    cells: s.cells,
  }));
  if (editingString) {
    const edited = { zoneId: zone?.id ?? "", cells: editingString.path };
    if (editingString.index < 0) chains.push(edited);
    else chains[editingString.index] = edited;
  }
  const editingNo = editingString
    ? editingString.index < 0
      ? chains.length
      : editingString.index + 1
    : 0;
  const zoneStrings = chains
    .map((s, i) => ({ ...s, no: i + 1 }))
    .filter((s) => s.zoneId === zone?.id);
  const blocked = (c: Cell) =>
    zoneStrings.some((s) => s.no !== editingNo && hasCell(s.cells, c));
  const setPath = (f: (p: Cell[]) => Cell[]) =>
    setMode((m) => (m.kind === "string" ? { ...m, path: f(m.path) } : m));

  const moduleIds = new Map(
    (layout?.modules ?? [])
      .filter((m) => m.zoneId === zone?.id)
      .map((m) => [cellKey(m), m.id]),
  );
  // 구역 편집 중에는 입력한 크기를 격자에 바로 보여 준다(범위 밖이면 저장된 크기).
  const rows =
    (editingZone && sizeOf(mode.rows, ZONE_MAX_ROWS)) || (zone?.rows ?? 0);
  const cols =
    (editingZone && sizeOf(mode.cols, ZONE_MAX_COLS)) || (zone?.cols ?? 0);
  const mapped = zoneStrings.reduce((n, s) => n + s.cells.length, 0);
  const zoneEditMsg = editingZone
    ? sizeError(mode) ||
      zoneEditError(draft, { ...zone, name: mode.name, rows, cols })
    : "";
  const addZoneMsg =
    mode.kind === "addZone"
      ? zoneNameError(mode.name, draft.zones) || sizeError(mode)
      : "";

  const kw = (n: number) => `${formatNumber((n * ratedW) / 1000, 1)} kW`;

  return (
    <div className="flex flex-col gap-4">
      <p
        role={notice?.ok === false ? "alert" : "status"}
        className={cn("text-sm", notice?.ok ? "text-ok" : "text-cr")}
      >
        {notice && `${notice.ok ? "✓" : "!"} ${notice.message}`}
      </p>

      {/* 구역 */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="구역"
      >
        {draft.zones.map((z, i) => (
          <Button
            key={z.id}
            aria-pressed={z.id === zone?.id}
            disabled={busy}
            onClick={() => setZi(i)}
            className={
              z.id === zone?.id
                ? "font-bold shadow-[inset_0_0_0_2px_var(--ac)]"
                : undefined
            }
          >
            {z.name}
          </Button>
        ))}
        <Button disabled={busy} onClick={startZone}>
          + 구역 추가
        </Button>
      </div>

      {mode.kind === "addZone" && (
        <section
          aria-label="구역 추가"
          className="rounded-md border border-ln bg-sf2 p-4"
        >
          <h3 className="mb-3 text-sm font-semibold">구역 추가</h3>
          <ZoneFields
            form={mode}
            error={addZoneMsg}
            onChange={(f) => setMode({ kind: "addZone", ...f })}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button onClick={() => setMode({ kind: "idle" })}>취소</Button>
            <Button
              variant="primary"
              disabled={Boolean(addZoneMsg) || saving}
              onClick={() => {
                const next = {
                  ...draft,
                  zones: [
                    ...draft.zones,
                    {
                      id: nextZoneId(draft.zones),
                      name: mode.name.trim(),
                      rows: Number(mode.rows),
                      cols: Number(mode.cols),
                    },
                  ],
                };
                save(next, `구역을 추가했습니다: ${mode.name.trim()}`, (d) =>
                  setZi(d.zones.length - 1),
                );
              }}
            >
              추가
            </Button>
          </div>
        </section>
      )}

      {zone && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <b>
              {zone.name} · 격자 {rows}행 × {cols}열
            </b>
            <span className="text-mu">
              모듈 정격 {formatNumber(ratedW, 0)} W · 연결 {mapped} /{" "}
              {rows * cols}
            </span>
            <Button
              className="ml-auto"
              disabled={busy}
              onClick={() => setMode({ kind: "editZone", ...formOf(zone) })}
            >
              구역 편집
            </Button>
          </div>

          {editingZone && (
            <section
              aria-label={`${zone.name} 편집`}
              className="rounded-md border border-ln bg-sf2 p-4"
            >
              <h3 className="mb-3 text-sm font-semibold">{zone.name} 편집</h3>
              <ZoneFields
                form={mode}
                error={zoneEditMsg}
                onChange={(f) => setMode({ kind: "editZone", ...f })}
              />
              <div className="mt-3 flex justify-end gap-2">
                <Button onClick={() => setMode({ kind: "idle" })}>취소</Button>
                <Button
                  variant="primary"
                  disabled={Boolean(zoneEditMsg) || saving}
                  onClick={() =>
                    save(
                      {
                        ...draft,
                        zones: draft.zones.map((z) =>
                          z.id === zone.id
                            ? {
                                ...z,
                                name: mode.name.trim(),
                                rows,
                                cols,
                              }
                            : z,
                        ),
                      },
                      `구역을 저장했습니다: ${mode.name.trim()}`,
                    )
                  }
                >
                  완료
                </Button>
              </div>
            </section>
          )}

          {editingString && (
            <section
              aria-label={`스트링 ${editingNo} 연결`}
              className="flex flex-col gap-2 rounded-md border border-ac bg-sf2 p-4"
            >
              <h3 className="text-sm font-semibold" aria-live="polite">
                스트링 {editingNo}{" "}
                {editingString.reset
                  ? "초기화 후 다시 연결 중"
                  : editingString.index < 0
                    ? "새로 연결 중"
                    : "편집 중"}{" "}
                · {editingString.path.length}개
              </h3>
              <p className="text-xs text-mu">
                {editingString.method === "drag"
                  ? "첫 모듈에서 누른 채 연결 순서대로 끌어 주세요."
                  : editingString.fresh
                    ? "첫 번째 모듈부터 연결 순서대로 하나씩 누르세요."
                    : "빈 칸을 누르면 마지막 순서로 추가됩니다."}{" "}
                연결된 모듈을 두 번 누르거나 Delete 키를 누르면 빠집니다.
                키보드는 Enter로 추가합니다.
                {editingString.reset &&
                  " 취소하면 초기화 전 구성이 돌아옵니다."}
              </p>
              <div className="flex flex-wrap gap-2">
                {editingString.fresh && (
                  <div
                    role="group"
                    aria-label="연결 방식"
                    className="flex gap-2"
                  >
                    {(
                      [
                        ["drag", "1. 드래그로 긋기"],
                        ["one", "2. 하나씩 누르기"],
                      ] as const
                    ).map(([m, text]) => (
                      <Button
                        key={m}
                        aria-pressed={editingString.method === m}
                        onClick={() => setMode({ ...editingString, method: m })}
                        className={
                          editingString.method === m
                            ? "font-bold shadow-[inset_0_0_0_2px_var(--ac)]"
                            : undefined
                        }
                      >
                        {text}
                      </Button>
                    ))}
                  </div>
                )}
                <div className="ml-auto flex gap-2">
                  {!editingString.fresh && (
                    <Button
                      disabled={!editingString.path.length}
                      onClick={() =>
                        setMode({
                          ...editingString,
                          path: [],
                          fresh: true,
                          reset: true,
                          method: "drag",
                        })
                      }
                    >
                      초기화
                    </Button>
                  )}
                  <Button onClick={() => setMode({ kind: "idle" })}>
                    취소
                  </Button>
                  <Button
                    variant="primary"
                    disabled={
                      saving ||
                      (editingString.index < 0 && !editingString.path.length)
                    }
                    onClick={() => {
                      const strings = draft.strings.map((s) => ({ ...s }));
                      const edited = {
                        zoneId: zone.id,
                        cells: editingString.path,
                      };
                      if (editingString.index < 0) strings.push(edited);
                      else strings[editingString.index] = edited;
                      save(
                        { ...draft, strings },
                        editingString.path.length
                          ? `스트링 ${editingNo} 연결을 저장했습니다.`
                          : `스트링 ${editingNo} 연결을 모두 해제했습니다.`,
                      );
                    }}
                  >
                    완료
                  </Button>
                </div>
              </div>
            </section>
          )}

          <StringGrid
            label={`${zone.name} 모듈 배치`}
            rows={rows}
            cols={cols}
            strings={zoneStrings}
            moduleIds={moduleIds}
            editingNo={editingNo}
            method={editingString?.method ?? "one"}
            onAdd={(c) => setPath((p) => appendCell(p, c, blocked))}
            onVisit={(c) => setPath((p) => extendPath(p, c, blocked))}
            onRemove={(c) => setPath((p) => removeCell(p, c))}
          />
          <p className="text-xs text-mu">
            큰 숫자는 스트링 안의 연결 순서이고, 화살표는 다음 모듈 방향입니다.
          </p>

          {/* 스트링 */}
          <ul
            aria-label={`${zone.name} 스트링`}
            className="grid grid-cols-2 gap-2 max-sm:grid-cols-1"
          >
            {zoneStrings.map((s) => {
              const index = s.no - 1;
              return (
                <li
                  key={s.no}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg border border-ln bg-sf2 py-3 pr-3 pl-0",
                    s.no === editingNo && "border-ac",
                  )}
                >
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn("h-10 w-2.5 rounded-r", stringSwatch(s.no))}
                    />
                    <span>
                      <b className="block">스트링 {s.no}</b>
                      <span className="text-xs text-mu">
                        {s.cells.length}개 · {kw(s.cells.length)}
                      </span>
                    </span>
                  </span>
                  <Button
                    aria-label={`스트링 ${s.no} 편집`}
                    disabled={busy}
                    onClick={() =>
                      setMode({
                        kind: "string",
                        index: index < draft.strings.length ? index : -1,
                        path: [...s.cells],
                        method: "one",
                        fresh: false,
                        reset: false,
                      })
                    }
                  >
                    편집
                  </Button>
                </li>
              );
            })}
            <li>
              <Button
                className="h-full min-h-16 w-full"
                disabled={busy}
                onClick={() =>
                  setMode({
                    kind: "string",
                    index: -1,
                    path: [],
                    method: "drag",
                    fresh: true,
                    reset: false,
                  })
                }
              >
                + 스트링 추가
              </Button>
            </li>
          </ul>
        </>
      )}
    </div>
  );
}

/** MLPE 구성 편집 탭 (EDIT-002). 관리자만 */
export function MlpeConfigTab({ plant }: { plant: PlantProfile }) {
  const config = useQuery({
    queryKey: ["mlpe-config", plant.id],
    queryFn: async () => {
      try {
        return await getMlpeConfig(plant.id);
      } catch (err) {
        // MLPE가 없는 발전소
        if (err instanceof ApiError && err.code === "MLPE_NOT_FOUND")
          return null;
        throw err;
      }
    },
    staleTime: Infinity,
  });
  if (config.isPending) return <Loading />;
  if (config.isError) return <ErrorState onRetry={() => config.refetch()} />;
  if (config.data === undefined)
    return <EmptyState>구성을 불러오지 못했습니다.</EmptyState>;
  return <Editor key={plant.id} plant={plant} saved={config.data} />;
}
