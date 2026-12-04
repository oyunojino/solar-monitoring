/**
 * MLPE 구성 편집 (EDIT-002). 구역(행·열 격자)과 스트링(모듈 연결 순서) 계산.
 * 화면과 가짜 API가 함께 쓴다. 격자 범위는 목업 기준 행 1~8, 열 1~12.
 */
import { moduleName } from "./rules";

export const ZONE_MAX_ROWS = 8;
export const ZONE_MAX_COLS = 12;
/** 새 구역 기본 크기 */
export const NEW_ZONE_SIZE = { rows: 4, cols: 8 } as const;

export type Cell = { row: number; col: number };
export type EditZone = { id: string; name: string; rows: number; cols: number };
/** 스트링 하나: 한 구역 안에서 연결 순서대로 */
export type EditString = { zoneId: string; cells: Cell[] };
export type MlpeDraft = { zones: EditZone[]; strings: EditString[] };

type ModuleLike = {
  zoneId: string;
  row: number;
  col: number;
  stringNo: number;
  order: number;
};

export const sameCell = (a: Cell, b: Cell) =>
  a.row === b.row && a.col === b.col;
export const hasCell = (list: readonly Cell[], c: Cell) =>
  list.some((x) => sameCell(x, c));
export const cellKey = (c: Cell) => `${c.row}-${c.col}`;

/** 저장된 구성을 편집용으로: 스트링 번호순, 칸은 연결 순서대로 */
export function draftOf(
  zones: readonly EditZone[],
  modules: readonly ModuleLike[],
): MlpeDraft {
  const byString = new Map<number, ModuleLike[]>();
  for (const m of modules)
    byString.set(m.stringNo, [...(byString.get(m.stringNo) ?? []), m]);
  return {
    zones: zones.map((z) => ({ ...z })),
    strings: [...byString.keys()]
      .sort((a, b) => a - b)
      .map((no) => {
        const ms = byString.get(no)!.sort((a, b) => a.order - b.order);
        return {
          zoneId: ms[0].zoneId,
          cells: ms.map(({ row, col }) => ({ row, col })),
        };
      }),
  };
}

/**
 * 드래그로 칸을 지날 때 경로를 늘린다.
 * - 바로 앞 칸으로 되돌아가면 마지막 칸을 뺀다.
 * - 이미 있는 칸이나 막힌 칸(다른 스트링)은 넣지 않는다.
 * - 칸을 건너뛰면(빠르게 끌 때) 가로·세로·대각선으로 사이 칸을 채운다.
 */
export function extendPath(
  path: readonly Cell[],
  target: Cell,
  blocked: (c: Cell) => boolean,
): Cell[] {
  const list = [...path];
  if (list.length > 1 && sameCell(list[list.length - 2], target))
    return list.slice(0, -1);
  if (!list.length) return blocked(target) ? list : [target];
  if (hasCell(list, target)) return list;
  let { row, col } = list[list.length - 1];
  while (row !== target.row || col !== target.col) {
    row += Math.sign(target.row - row);
    col += Math.sign(target.col - col);
    const c = { row, col };
    if (!blocked(c) && !hasCell(list, c)) list.push(c);
  }
  return list;
}

/** 하나씩 누르기: 빈 칸이면 마지막 순서로 */
export const appendCell = (
  path: readonly Cell[],
  c: Cell,
  blocked: (c: Cell) => boolean,
): Cell[] => (hasCell(path, c) || blocked(c) ? [...path] : [...path, c]);

/** 두 번 누르기·Delete: 연결에서 뺀다(앞뒤 칸이 이어진다) */
export const removeCell = (path: readonly Cell[], c: Cell): Cell[] =>
  path.filter((x) => !sameCell(x, c));

/** 다음 모듈 방향 */
export function arrowOf(a: Cell, b: Cell): string {
  const dr = Math.sign(b.row - a.row);
  const dc = Math.sign(b.col - a.col);
  const arrows: Record<string, string> = {
    "0,1": "→",
    "0,-1": "←",
    "1,0": "↓",
    "-1,0": "↑",
    "1,1": "↘",
    "1,-1": "↙",
    "-1,1": "↗",
    "-1,-1": "↖",
  };
  return arrows[`${dr},${dc}`] ?? "";
}

/** 구역 크기를 줄일 때 격자 밖으로 나가는 연결 모듈 수 */
export const cutCount = (
  draft: MlpeDraft,
  zoneId: string,
  rows: number,
  cols: number,
) =>
  draft.strings
    .filter((s) => s.zoneId === zoneId)
    .flatMap((s) => s.cells)
    .filter((c) => c.row >= rows || c.col >= cols).length;

/** 행·열 입력을 범위 안 정수로 */
export const clampSize = (text: string | number, max: number) =>
  Math.min(max, Math.max(1, Math.floor(Number(text)) || 1));

export function zoneNameError(
  name: string,
  zones: readonly EditZone[],
  exceptId?: string,
): string {
  const n = name.trim();
  if (!n) return "구역명을 입력하세요.";
  if (zones.some((z) => z.id !== exceptId && z.name === n))
    return "이미 있는 구역명입니다.";
  return "";
}

/** 구역 편집 오류: 이름, 그다음 격자 밖 모듈 */
export function zoneEditError(draft: MlpeDraft, zone: EditZone): string {
  const name = zoneNameError(zone.name, draft.zones, zone.id);
  if (name) return name;
  const cut = cutCount(draft, zone.id, zone.rows, zone.cols);
  return cut
    ? `연결된 모듈 ${cut}개가 격자 밖으로 나갑니다. 먼저 연결을 해제하세요.`
    : "";
}

/** 새 구역 이름 제안: 비어 있는 첫 "A구역" ~ "L구역" */
export const nextZoneName = (zones: readonly EditZone[]) =>
  [..."ABCDEFGHIJKL"]
    .map((x) => `${x}구역`)
    .find((n) => !zones.some((z) => z.name === n)) ?? "";

export const nextZoneId = (zones: readonly EditZone[]) =>
  `z${Math.max(0, ...zones.map((z) => Number(z.id.slice(1)) || 0)) + 1}`;

/** 저장 전 검사(가짜 API). 문제가 없으면 null */
export function checkDraft(draft: MlpeDraft): string | null {
  const ids = new Set<string>();
  for (const z of draft.zones) {
    if (!z.id || ids.has(z.id)) return "구역 ID가 올바르지 않습니다.";
    ids.add(z.id);
    if (zoneNameError(z.name, draft.zones, z.id))
      return "구역명이 비었거나 중복되었습니다.";
    const ok = (v: number, max: number) =>
      Number.isInteger(v) && v >= 1 && v <= max;
    if (!ok(z.rows, ZONE_MAX_ROWS) || !ok(z.cols, ZONE_MAX_COLS))
      return `격자는 행 1~${ZONE_MAX_ROWS}, 열 1~${ZONE_MAX_COLS}입니다.`;
  }
  const used = new Set<string>();
  for (const s of draft.strings) {
    const zone = draft.zones.find((z) => z.id === s.zoneId);
    if (!zone) return "없는 구역의 스트링입니다.";
    for (const c of s.cells) {
      const inGrid =
        Number.isInteger(c.row) &&
        Number.isInteger(c.col) &&
        c.row >= 0 &&
        c.col >= 0 &&
        c.row < zone.rows &&
        c.col < zone.cols;
      if (!inGrid) return "격자 밖 모듈이 있습니다.";
      const key = `${s.zoneId}:${cellKey(c)}`;
      if (used.has(key)) return "한 칸이 두 번 연결되었습니다.";
      used.add(key);
    }
  }
  return null;
}

/**
 * 편집 결과를 구성으로. 빈 스트링은 빼고 스트링 번호를 1부터 다시 매긴다.
 * 모듈 번호는 구역 순서 → 행 → 열 순으로 M01부터 다시 매긴다.
 */
export function layoutOf(draft: MlpeDraft) {
  const strings = draft.strings.filter((s) => s.cells.length);
  const zoneIndex = new Map(draft.zones.map((z, i) => [z.id, i]));
  const placed = strings.flatMap((s, si) =>
    s.cells.map((c, ci) => ({
      zoneId: s.zoneId,
      row: c.row,
      col: c.col,
      stringNo: si + 1,
      order: ci + 1,
    })),
  );
  placed.sort(
    (a, b) =>
      zoneIndex.get(a.zoneId)! - zoneIndex.get(b.zoneId)! ||
      a.row - b.row ||
      a.col - b.col,
  );
  return {
    stringCount: strings.length,
    zones: draft.zones.map((z) => ({ ...z })),
    modules: placed.map((m, i) => ({ id: moduleName(i + 1), no: i + 1, ...m })),
  };
}
