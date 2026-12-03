import { describe, expect, it } from "vitest";
import {
  averageVoltage,
  commStatus,
  formatGenerationTime,
  generationHours,
  gridStatus,
  hourlyEnergy,
  inverterStatus,
  maxWithFirstTime,
  operationStatus,
  sumCountedEnergy,
  totalCurrent,
} from "./rules";

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 3, h, m, s);

describe("MON-006 계통 상태", () => {
  it.each([
    [380, "normal"],
    [342, "normal"],
    [418, "normal"],
    [341.9, "abnormal_voltage"],
    [418.1, "abnormal_voltage"],
    [10.1, "abnormal_voltage"],
    [10, "outage"],
    [0, "outage"],
    [null, "outage"],
  ] as const)("선간전압 %s V → %s", (v, expected) => {
    expect(gridStatus(v, "line")).toBe(expected);
  });

  it.each([
    [220, "normal"],
    [207, "normal"],
    [233, "normal"],
    [206.9, "abnormal_voltage"],
    [233.1, "abnormal_voltage"],
    [9, "outage"],
  ] as const)("상전압 %s V → %s", (v, expected) => {
    expect(gridStatus(v, "phase")).toBe(expected);
  });
});

describe("MON-007 통신 상태", () => {
  const ref = at(10, 45);

  it("15분 안에 2개 이상 받으면 정상", () => {
    expect(commStatus([at(10, 35), at(10, 40)], ref)).toBe("normal");
  });

  it("1개뿐이면 비정상", () => {
    expect(commStatus([at(10, 40)], ref)).toBe("abnormal");
  });

  it("15분 경계(10:30)는 넣지 않고, 기준시간 이후는 세지 않는다", () => {
    expect(commStatus([at(10, 30), at(10, 40)], ref)).toBe("abnormal");
    expect(commStatus([at(10, 30, 1), at(10, 45)], ref)).toBe("normal");
    expect(commStatus([at(10, 40), at(10, 50)], ref)).toBe("abnormal");
  });
});

describe("MON-008 운영 상태", () => {
  it("DC 전류 0.5A 초과면 운영중, 이하면 정지", () => {
    expect(operationStatus("normal", 0.51)).toBe("running");
    expect(operationStatus("normal", 0.5)).toBe("stopped");
    expect(operationStatus("normal", null)).toBe("stopped");
  });

  it("통신 비정상이면 OLD", () => {
    expect(operationStatus("abnormal", 100)).toBe("old");
  });
});

describe("MON-009 최대출력", () => {
  it("최대값과 발생 시각, 같은 값이면 처음 시각", () => {
    expect(
      maxWithFirstTime([
        { at: at(10, 40), value: 712.4 },
        { at: at(10, 30), value: 712.4 },
        { at: at(11, 0), value: 700 },
      ]),
    ).toEqual({ value: 712.4, at: at(10, 30) });
  });

  it("값이 없으면 0", () => {
    expect(maxWithFirstTime([])).toEqual({ value: 0, at: null });
  });
});

describe("MON-010 발전량", () => {
  it("5분 구간 0.1kWh 이상만 원값으로 더한다", () => {
    expect(sumCountedEnergy([0.05, 0.1, 0.099, 2.34, 0.15])).toBeCloseTo(
      2.59,
      10,
    );
  });

  it("기준값을 바꿀 수 있다", () => {
    expect(sumCountedEnergy([0.05, 0.1, 0.5], 0.2)).toBe(0.5);
  });

  it("MON-015 시간대별로 나눈다", () => {
    const hours = hourlyEnergy([
      { at: at(9, 55), value: 1 },
      { at: at(10, 0), value: 2 },
      { at: at(10, 5), value: 0.05 },
    ]);
    expect(hours).toHaveLength(24);
    expect(hours[9]).toBe(1);
    expect(hours[10]).toBe(2);
  });
});

describe("MON-011 발전시간", () => {
  it("발전량 ÷ 발전소 용량", () => {
    expect(generationHours(1444.8, 998)).toBeCloseTo(1.4477, 4);
    expect(generationHours(100, 0)).toBe(0);
  });

  it.each([
    [1.4477, "1시간 27분"],
    [0.5, "0시간 30분"],
    [2, "2시간 0분"],
    [1 + 59.5 / 60, "2시간 0분"],
    [1 + 29 / 3600, "1시간 0분"],
    [1 + 31 / 3600, "1시간 1분"],
    [0, "0"],
    [0.004, "0"],
  ])("%s시간 → %s", (hours, expected) => {
    expect(formatGenerationTime(hours)).toBe(expected);
  });
});

describe("MON-012 전압, MON-013 전류", () => {
  it("R, S, T 전압 중 10V 이상 값만 평균", () => {
    expect(
      averageVoltage([
        { r: 380, s: 382, t: 384 },
        { r: 0, s: 9.9, t: 386 },
      ]),
    ).toBe(383);
  });

  it("10V 이상 값이 없으면 0", () => {
    expect(averageVoltage([{ r: 1, s: 2, t: 3 }])).toBe(0);
    expect(averageVoltage([])).toBe(0);
  });

  it("인버터별 R, S, T 평균을 모두 더한다", () => {
    expect(
      totalCurrent([
        { r: 100, s: 101, t: 102 },
        { r: 50, s: 50, t: 53 },
      ]),
    ).toBe(152);
  });
});

describe("인버터 상태", () => {
  it("통신 비정상이면 알람과 관계없이 OLD", () => {
    expect(inverterStatus("abnormal", ["inverter_fault"], 10)).toBe("old");
  });

  it("해제되지 않은 알람 중 가장 높은 등급의 유형", () => {
    expect(
      inverterStatus("normal", ["low_generation", "inverter_fault"], 10),
    ).toBe("fault");
    expect(inverterStatus("normal", ["low_generation"], 10)).toBe(
      "low_generation",
    );
  });

  it("알람이 없으면 DC 전류로 정상과 정지를 나눈다", () => {
    expect(inverterStatus("normal", [], 0.6)).toBe("ok");
    expect(inverterStatus("normal", [], 0.5)).toBe("stopped");
  });
});
