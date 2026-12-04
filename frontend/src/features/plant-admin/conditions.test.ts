import { describe, expect, it } from "vitest";
import type { PlantProfile } from "@/api/types";
import { fitPlant, parseAdminParams, toAdminSearch } from "./conditions";

const parse = (s: string, admin = true) =>
  parseAdminParams(new URLSearchParams(s), admin);

describe("발전소 관리 조건", () => {
  it("주소 값을 읽고, 관리자 전용 탭은 관리자만", () => {
    expect(parse("q=%20햇살%20&province=전남&plant=p-a&tab=devices")).toEqual({
      q: "햇살",
      province: "전남",
      plantId: "p-a",
      tab: "devices",
    });
    expect(parse("tab=devices", false).tab).toBe("info");
    expect(parse("tab=etc").tab).toBe("info");
  });

  it("목록에 없는 발전소는 첫 발전소로, 주소는 빈 조건과 기본 탭을 뺀다", () => {
    const items = [{ id: "p-a" }, { id: "p-b" }] as PlantProfile[];
    expect(fitPlant(parse("plant=p-b"), items).plantId).toBe("p-b");
    expect(fitPlant(parse("plant=p-z"), items).plantId).toBe("p-a");
    expect(fitPlant(parse(""), []).plantId).toBe("");
    expect(
      toAdminSearch({ q: "", province: "", plantId: "p-a", tab: "info" }),
    ).toBe("plant=p-a");
    expect(
      toAdminSearch({
        q: "새",
        province: "경기",
        plantId: "p-a",
        tab: "devices",
      }),
    ).toBe("q=%EC%83%88&province=%EA%B2%BD%EA%B8%B0&plant=p-a&tab=devices");
  });
});
