import { describe, expect, it } from "vitest";
import {
  clampRange,
  inverterLabel,
  parseHistoryParams,
  switchTab,
  toHistorySearch,
} from "./conditions";

const NOW = new Date(2026, 11, 3, 10, 45);
const PLANTS = new Set(["p-a", "p-b"]);
const parse = (q: string, canSeeControls = true) =>
  parseHistoryParams(new URLSearchParams(q), {
    now: NOW,
    plantIds: PLANTS,
    canSeeControls,
  });

describe("이력 조회 조건 (HIS-001)", () => {
  it("기본: 알람 이력, 최근 30일, 전체 발전소, 1페이지", () => {
    expect(parse("")).toEqual({
      tab: "alarm",
      from: "2026-11-04",
      to: "2026-12-03",
      plantId: "",
      type: "",
      level: "",
      ack: "",
      requesterId: "",
      result: "",
      inverterId: "",
      page: 1,
      alarmId: "",
    });
  });

  it("주소의 조건을 읽고, 잘못된 값은 버린다", () => {
    expect(
      parse(
        "tab=alarm&from=2026-10-01&to=2026-10-31&plant=p-b&type=grid_fault&level=x&ack=unacked&page=3",
      ),
    ).toMatchObject({
      from: "2026-10-01",
      to: "2026-10-31",
      plantId: "p-b",
      type: "grid_fault",
      level: "",
      ack: "unacked",
      page: 3,
    });
    expect(parse("plant=p-z&page=-2")).toMatchObject({ plantId: "", page: 1 });
    expect(parse("alarm=al-1").alarmId).toBe("al-1");
    expect(parse("tab=control&alarm=al-1").alarmId).toBe("");
  });

  it("고객은 제어 이력 탭을 쓸 수 없다", () => {
    expect(parse("tab=control", false).tab).toBe("alarm");
    expect(
      parse("tab=control&requester=u-admin&result=timeout&type=grid_fault"),
    ).toMatchObject({
      tab: "control",
      requesterId: "u-admin",
      result: "timeout",
      type: "",
    });
  });

  it("기간: 미래는 오늘까지, 1년을 넘으면 끝에서 1년, 뒤바뀌면 기본", () => {
    expect(clampRange("2026-11-01", "2026-12-31", NOW)).toEqual({
      from: "2026-11-01",
      to: "2026-12-03",
    });
    expect(clampRange("2024-01-01", "2026-06-30", NOW)).toEqual({
      from: "2025-06-30",
      to: "2026-06-30",
    });
    expect(clampRange("2026-12-03", "2026-11-01", NOW)).toEqual({
      from: "2026-11-04",
      to: "2026-12-03",
    });
    expect(clampRange("bad", null, NOW)).toEqual({
      from: "2026-11-04",
      to: "2026-12-03",
    });
  });

  it("주소로 바꿀 때 빈 조건과 1페이지는 뺀다", () => {
    expect(toHistorySearch(parse("ack=unacked"))).toBe(
      "tab=alarm&from=2026-11-04&to=2026-12-03&ack=unacked",
    );
    expect(toHistorySearch({ ...parse(""), page: 2, plantId: "p-a" })).toBe(
      "tab=alarm&from=2026-11-04&to=2026-12-03&plant=p-a&page=2",
    );
  });

  it("제어 이력의 인버터 조건은 주소의 발전소에 속할 때만", () => {
    expect(parse("tab=control&plant=p-a&inverter=p-a-inv3").inverterId).toBe(
      "p-a-inv3",
    );
    expect(parse("tab=control&plant=p-a&inverter=p-b-inv3").inverterId).toBe(
      "",
    );
    expect(parse("tab=control&inverter=p-a-inv3").inverterId).toBe("");
    expect(parse("tab=alarm&plant=p-a&inverter=p-a-inv3").inverterId).toBe("");
    expect(
      toHistorySearch(parse("tab=control&plant=p-a&inverter=p-a-inv3")),
    ).toContain("inverter=p-a-inv3"); // 서버 형식은 발전소가 있으면 그대로(서버가 발전소와 함께 거른다)
    expect(parse("tab=control&plant=p-a&inverter=INV-003").inverterId).toBe(
      "INV-003",
    );
    expect(parse("tab=control&inverter=INV-003").inverterId).toBe("");
    expect(parse("tab=control&plant=p-a&inverter=a%20b").inverterId).toBe("");
  });

  it("인버터 조건 표시 이름", () => {
    expect(inverterLabel("INV-003", "INV-01")).toBe("INV-01");
    expect(inverterLabel("p-a-inv3")).toBe("INV-03");
    expect(inverterLabel("INV-003")).toBe("INV-003");
  });

  it("탭을 바꾸면 기간과 발전소만 남긴다", () => {
    const p = parse(
      "from=2026-10-01&to=2026-10-31&plant=p-a&type=comm_loss&page=4",
    );
    expect(switchTab(p, "control")).toMatchObject({
      tab: "control",
      from: "2026-10-01",
      plantId: "p-a",
      type: "",
      page: 1,
    });
  });
});
