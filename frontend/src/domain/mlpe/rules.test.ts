import { describe, expect, it } from "vitest";
import {
  barRatio,
  formatModuleKwh,
  formatModuleW,
  formatRatedPercent,
  integrateEnergyKwh,
  lowModules,
  meterDeltaKwh,
  moduleName,
  percentOfRated,
  topModule,
  zoneAverages,
} from "./rules";

const v = (id: string, zoneId: string, value: number) => ({
  id,
  zoneId,
  value,
});

describe("저발전 모듈 (MLPE-007)", () => {
  it("같은 구역 평균의 70% 미만", () => {
    // A 평균 300 → 기준 210, B 평균 100 → 기준 70
    const values = [
      v("M01", "A", 400),
      v("M02", "A", 300),
      v("M03", "A", 209),
      v("M04", "A", 291),
      v("M05", "B", 100),
      v("M06", "B", 130),
      v("M07", "B", 70),
    ];
    expect(zoneAverages(values).get("A")).toBe(300);
    expect([...lowModules(values)]).toEqual(["M03"]);
  });

  it("70%와 같으면 저발전이 아니다", () => {
    expect(
      lowModules([v("a", "Z", 100), v("b", "Z", 70), v("c", "Z", 130)]).size,
    ).toBe(0);
  });

  it("구역 평균이 0이면 판정하지 않는다", () => {
    expect(lowModules([v("a", "Z", 0), v("b", "Z", 0)]).size).toBe(0);
  });
});

describe("최고 모듈", () => {
  it("가장 큰 값, 같으면 앞 모듈, 모두 0이면 없음", () => {
    expect(
      topModule([v("M01", "A", 5), v("M02", "B", 7), v("M03", "B", 7)])?.id,
    ).toBe("M02");
    expect(topModule([v("M01", "A", 0)])).toBeNull();
  });
});

describe("실발전량·발전량 (MLPE-003)", () => {
  it("발전량은 출력의 시간 적분, 실발전량은 누적 전력량 차이", () => {
    // 600 W로 5분씩 12번 = 1시간 = 0.6 kWh
    expect(integrateEnergyKwh(Array(12).fill(600), 5)).toBeCloseTo(0.6);
    expect(meterDeltaKwh(1_000_000, 1_000_612)).toBeCloseTo(0.612);
    expect(meterDeltaKwh(10, 5)).toBe(0);
  });
});

describe("표시", () => {
  it("정격 대비 %, 막대, 소수점", () => {
    expect(percentOfRated(508.2, 550)).toBeCloseTo(92.4);
    expect(formatRatedPercent(92.4)).toBe("92.4");
    expect(barRatio(1.2, 2.4)).toBe(0.5);
    expect(barRatio(1, 0)).toBe(0);
    expect(formatModuleKwh(1.754)).toBe("1.75");
    expect(formatModuleKwh(1234.5)).toBe("1,234.50");
    expect(formatModuleW(512.6)).toBe("513");
    expect(formatModuleKwh(null)).toBe("--");
    expect(moduleName(7)).toBe("M07");
  });
});
