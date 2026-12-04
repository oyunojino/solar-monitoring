import { describe, expect, it } from "vitest";
import {
  appendCell,
  arrowOf,
  checkDraft,
  clampSize,
  cutCount,
  draftOf,
  extendPath,
  layoutOf,
  type MlpeDraft,
  nextZoneId,
  nextZoneName,
  removeCell,
  zoneEditError,
} from "./edit";

const c = (row: number, col: number) => ({ row, col });
const free = () => false;
const zoneA = { id: "z1", name: "A구역", rows: 2, cols: 4 };
const zoneB = { id: "z2", name: "B구역", rows: 1, cols: 3 };
const draft: MlpeDraft = {
  zones: [zoneA, zoneB],
  strings: [
    {
      zoneId: "z1",
      cells: [c(0, 0), c(0, 1), c(0, 2), c(0, 3), c(1, 3), c(1, 2)],
    },
    { zoneId: "z2", cells: [c(0, 2), c(0, 1)] },
  ],
};

describe("스트링 연결 경로 (EDIT-002)", () => {
  it("드래그: 건너뛴 칸은 가로·세로·대각선으로 채우고, 되돌아가면 뺀다", () => {
    expect(extendPath([], c(0, 0), free)).toEqual([c(0, 0)]);
    expect(extendPath([c(0, 0)], c(0, 3), free)).toEqual([
      c(0, 0),
      c(0, 1),
      c(0, 2),
      c(0, 3),
    ]);
    expect(extendPath([c(0, 0)], c(2, 2), free)).toEqual([
      c(0, 0),
      c(1, 1),
      c(2, 2),
    ]);
    expect(extendPath([c(0, 0), c(0, 1)], c(0, 0), free)).toEqual([c(0, 0)]);
    expect(extendPath([c(0, 0), c(0, 1)], c(0, 1), free)).toEqual([
      c(0, 0),
      c(0, 1),
    ]);
  });

  it("다른 스트링 칸은 시작·통과할 수 없다", () => {
    const blocked = (x: { row: number; col: number }) => x.col === 1;
    expect(extendPath([], c(0, 1), blocked)).toEqual([]);
    expect(extendPath([c(0, 0)], c(0, 2), blocked)).toEqual([c(0, 0), c(0, 2)]);
  });

  it("하나씩 누르기와 삭제", () => {
    expect(appendCell([c(0, 0)], c(1, 3), free)).toEqual([c(0, 0), c(1, 3)]);
    expect(appendCell([c(0, 0)], c(0, 0), free)).toEqual([c(0, 0)]);
    expect(appendCell([c(0, 0)], c(0, 1), () => true)).toEqual([c(0, 0)]);
    expect(removeCell([c(0, 0), c(0, 1), c(0, 2)], c(0, 1))).toEqual([
      c(0, 0),
      c(0, 2),
    ]);
  });

  it("다음 모듈 방향", () => {
    expect(arrowOf(c(0, 0), c(0, 1))).toBe("→");
    expect(arrowOf(c(1, 3), c(1, 2))).toBe("←");
    expect(arrowOf(c(0, 3), c(1, 3))).toBe("↓");
    expect(arrowOf(c(1, 0), c(0, 0))).toBe("↑");
    expect(arrowOf(c(0, 0), c(3, 5))).toBe("↘");
    expect(arrowOf(c(2, 2), c(0, 0))).toBe("↖");
  });
});

describe("구역 편집 (EDIT-002)", () => {
  it("크기를 줄여 연결 모듈이 밖으로 나가면 오류", () => {
    expect(cutCount(draft, "z1", 1, 4)).toBe(2);
    expect(cutCount(draft, "z1", 2, 2)).toBe(4);
    expect(zoneEditError(draft, { ...zoneA, rows: 1 })).toBe(
      "연결된 모듈 2개가 격자 밖으로 나갑니다. 먼저 연결을 해제하세요.",
    );
    expect(zoneEditError(draft, { ...zoneA, name: " " })).toBe(
      "구역명을 입력하세요.",
    );
    expect(zoneEditError(draft, { ...zoneA, name: "B구역" })).toBe(
      "이미 있는 구역명입니다.",
    );
    expect(zoneEditError(draft, { ...zoneA, rows: 8, cols: 12 })).toBe("");
  });

  it("행·열은 1~최대 정수, 새 구역 이름·ID", () => {
    expect(clampSize("0", 8)).toBe(1);
    expect(clampSize("20", 8)).toBe(8);
    expect(clampSize("3.7", 8)).toBe(3);
    expect(clampSize("", 12)).toBe(1);
    expect(nextZoneName(draft.zones)).toBe("C구역");
    expect(nextZoneId(draft.zones)).toBe("z3");
  });
});

describe("저장", () => {
  it("모듈 번호는 구역→행→열, 스트링 안 순서는 연결 순서", () => {
    const layout = layoutOf({
      ...draft,
      strings: [{ zoneId: "z1", cells: [] }, ...draft.strings],
    });
    expect(layout.stringCount).toBe(2);
    expect(
      layout.modules.map(
        (m) =>
          `${m.id}:${m.zoneId}(${m.row},${m.col})S${m.stringNo}#${m.order}`,
      ),
    ).toEqual([
      "M01:z1(0,0)S1#1",
      "M02:z1(0,1)S1#2",
      "M03:z1(0,2)S1#3",
      "M04:z1(0,3)S1#4",
      "M05:z1(1,2)S1#6",
      "M06:z1(1,3)S1#5",
      "M07:z2(0,1)S2#2",
      "M08:z2(0,2)S2#1",
    ]);
  });

  it("저장된 구성을 다시 편집용으로", () => {
    const layout = layoutOf(draft);
    expect(draftOf(layout.zones, layout.modules)).toEqual(draft);
  });

  it("서버 검사: 격자 밖, 중복 칸, 없는 구역, 크기, 이름", () => {
    expect(checkDraft(draft)).toBeNull();
    const withString = (
      cells: { row: number; col: number }[],
      zoneId = "z2",
    ) => ({
      ...draft,
      strings: [...draft.strings, { zoneId, cells }],
    });
    expect(checkDraft(withString([c(0, 3)]))).toBe("격자 밖 모듈이 있습니다.");
    expect(checkDraft(withString([c(0, 0), c(0, 0)]))).toBe(
      "한 칸이 두 번 연결되었습니다.",
    );
    expect(checkDraft(withString([c(0, 1)]))).toBe(
      "한 칸이 두 번 연결되었습니다.",
    );
    expect(checkDraft(withString([c(0, 0)], "z9"))).toBe(
      "없는 구역의 스트링입니다.",
    );
    expect(
      checkDraft({ ...draft, zones: [{ ...zoneA, rows: 9 }, zoneB] }),
    ).toBe("격자는 행 1~8, 열 1~12입니다.");
    expect(
      checkDraft({ ...draft, zones: [zoneA, { ...zoneB, name: "A구역" }] }),
    ).toBe("구역명이 비었거나 중복되었습니다.");
  });
});
