import { describe, expect, it } from "vitest";
import { findMenu, visibleMenu } from "./menu";

const labels = (role?: Parameters<typeof visibleMenu>[0]) =>
  visibleMenu(role).map((m) => m.label);

describe("권한별 메뉴", () => {
  it("관리자는 모든 메뉴를 본다", () => {
    expect(labels("admin")).toEqual([
      "통합 대시보드",
      "실시간 모니터링",
      "발전소 모니터링",
      "MLPE 정보",
      "발전소 제어",
      "IV 스캔·기동정지",
      "알람/제어 이력",
      "설비 포인트",
      "RTU 통신 이력",
      "발전소 관리",
      "시스템 관리",
      "마이페이지",
    ]);
  });

  it("운영자는 시스템 관리를 보지 못한다(발전소 관리는 읽기 전용으로 본다)", () => {
    expect(labels("operator")).toContain("발전소 관리");
    expect(labels("operator")).not.toContain("시스템 관리");
    expect(labels("operator")).toContain("발전소 제어");
    expect(labels("operator")).toHaveLength(11);
  });

  it("고객은 제어, IV 스캔, 설비 포인트, RTU, 시스템 관리를 보지 못한다", () => {
    expect(labels("customer")).toEqual([
      "통합 대시보드",
      "실시간 모니터링",
      "발전소 모니터링",
      "MLPE 정보",
      "알람/제어 이력",
      "발전소 관리",
      "마이페이지",
    ]);
  });

  it("권한을 모르면 모두가 볼 수 있는 메뉴만 보여 준다", () => {
    expect(labels(undefined)).toEqual(labels("customer"));
  });
});

describe("findMenu", () => {
  it("하위 경로도 메뉴를 찾는다", () => {
    expect(findMenu("/admin/plants/12")?.label).toBe("발전소 관리");
    expect(findMenu("/plants")?.label).toBe("발전소 모니터링");
  });

  it("비슷한 경로와 헷갈리지 않는다", () => {
    expect(findMenu("/plantsx")).toBeUndefined();
  });
});
