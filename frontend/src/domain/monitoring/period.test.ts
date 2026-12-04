import { describe, expect, it } from "vitest";
import {
  availabilityPercent,
  averageRange,
  changeDirection,
  changePercent,
  checkPeriod,
  comparisonPeriod,
  dailyAverage,
  formatChange,
  parseDateRange,
  parsePeriod,
  periodKey,
  periodUntil,
} from "./period";

const D = (y: number, m: number, d = 1, h = 0, mi = 0) =>
  new Date(y, m - 1, d, h, mi);
const NOW = D(2026, 12, 3, 10, 45);

describe("기간 (PMON-001)", () => {
  it("단위별 키와 범위", () => {
    expect(periodKey("day", NOW)).toBe("2026-12-03");
    expect(periodKey("month", NOW)).toBe("2026-12");
    expect(periodKey("year", NOW)).toBe("2026");

    expect(parsePeriod("day", "2026-02-28")).toMatchObject({
      start: D(2026, 2, 28),
      end: D(2026, 3, 1),
    });
    expect(parsePeriod("month", "2026-12")).toMatchObject({
      start: D(2026, 12),
      end: D(2027, 1),
    });
    expect(parsePeriod("year", "2025")).toMatchObject({
      start: D(2025, 1),
      end: D(2026, 1),
    });
  });

  it("형식이 틀리거나 없는 날짜는 null", () => {
    expect(parsePeriod("day", "2026-02-30")).toBeNull();
    expect(parsePeriod("month", "2026-13")).toBeNull();
    expect(parsePeriod("day", "2026-12")).toBeNull();
    expect(parsePeriod("year", "abc")).toBeNull();
  });

  it("설치일 이전에 끝나거나 아직 시작하지 않은 기간은 조회할 수 없다", () => {
    const installed = D(2023, 4, 1);
    expect(checkPeriod(parsePeriod("month", "2023-03"), installed, NOW)).toBe(
      "before_install",
    );
    expect(checkPeriod(parsePeriod("year", "2023"), installed, NOW)).toBe("ok");
    expect(checkPeriod(parsePeriod("day", "2026-12-04"), installed, NOW)).toBe(
      "future",
    );
    expect(checkPeriod(parsePeriod("day", "2026-12-03"), installed, NOW)).toBe(
      "ok",
    );
    expect(checkPeriod(null, installed, NOW)).toBe("invalid");
  });

  it("진행 중인 기간은 조회 시점까지 집계한다", () => {
    expect(periodUntil(parsePeriod("month", "2026-12")!, NOW)).toEqual({
      until: NOW,
      inProgress: true,
    });
    expect(periodUntil(parsePeriod("month", "2026-11")!, NOW)).toEqual({
      until: D(2026, 12),
      inProgress: false,
    });
  });
});

describe("비교 기간 (PMON-005, PMON-012)", () => {
  it("일간은 전일, 진행 중이면 전일 같은 시각까지", () => {
    const p = parsePeriod("day", "2026-12-03")!;
    expect(comparisonPeriod(p, NOW)).toEqual({
      start: D(2026, 12, 2),
      until: D(2026, 12, 2, 10, 45),
    });
    const past = parsePeriod("day", "2026-12-01")!;
    expect(comparisonPeriod(past, past.end)).toEqual({
      start: D(2026, 11, 30),
      until: D(2026, 12, 1),
    });
  });

  it("월간은 전년 동월, 년간은 전년 같은 기간", () => {
    const m = parsePeriod("month", "2026-12")!;
    expect(comparisonPeriod(m, NOW)).toEqual({
      start: D(2025, 12),
      until: D(2025, 12, 3, 10, 45),
    });
    const y = parsePeriod("year", "2025")!;
    expect(comparisonPeriod(y, y.end)).toEqual({
      start: D(2024, 1),
      until: D(2025, 1),
    });
  });

  it("증감률은 소수 첫째 자리, 비교 값이 없으면 --", () => {
    expect(changePercent(4664.2, 4388.6)).toBeCloseTo(6.2798, 3);
    expect(formatChange(changePercent(4664.2, 4388.6))).toBe("+6.3");
    expect(formatChange(-2.14)).toBe("-2.1");
    expect(formatChange(0.04)).toBe("0.0");
    expect(formatChange(changePercent(10, 0))).toBe("--");
    expect(formatChange(changePercent(10, null))).toBe("--");
  });

  it("증감은 화살표와 글자로 표시한다", () => {
    expect(changeDirection(6.3)).toBe("▲ 증가");
    expect(changeDirection(-2.1)).toBe("▼ 감소");
    expect(changeDirection(0.01)).toBe("변동 없음");
    expect(changeDirection(null)).toBe("비교 데이터 없음");
  });
});

describe("일 평균 발전량 (PMON-007)", () => {
  const installed = D(2023, 4, 1);

  it("끝난 월은 그 달의 일수", () => {
    expect(
      averageRange(parsePeriod("month", "2026-11")!, installed, NOW).days,
    ).toBe(30);
    expect(
      averageRange(parsePeriod("year", "2024")!, installed, NOW).days,
    ).toBe(366);
  });

  it("진행 중인 기간은 전일까지", () => {
    expect(
      averageRange(parsePeriod("month", "2026-12")!, installed, NOW),
    ).toEqual({
      start: D(2026, 12, 1),
      until: D(2026, 12, 3),
      days: 2,
    });
    expect(
      averageRange(parsePeriod("year", "2026")!, installed, NOW).days,
    ).toBe(336);
  });

  it("설치한 해는 설치일부터", () => {
    expect(
      averageRange(parsePeriod("year", "2023")!, installed, NOW).days,
    ).toBe(275);
  });

  it("대상 일수가 0이면(매월 1일) 값이 없다", () => {
    const first = D(2026, 12, 1, 9);
    expect(
      averageRange(parsePeriod("month", "2026-12")!, installed, first).days,
    ).toBe(0);
    expect(dailyAverage(100, 0)).toBeNull();
    expect(dailyAverage(81452.4, 30)).toBeCloseTo(2715.08, 2);
  });
});

describe("가동률 (PMON-013)", () => {
  const slot = (irradianceWm2: number, running: boolean, commOk = true) => ({
    irradianceWm2,
    running,
    commOk,
  });

  it("일사량 50W/m² 이상인 시간 중 운전한 비율", () => {
    expect(
      availabilityPercent([
        slot(49, false),
        slot(50, true),
        slot(600, true),
        slot(700, false),
      ]),
    ).toBeCloseTo(66.667, 2);
  });

  it("통신 두절 구간은 제외한다", () => {
    expect(
      availabilityPercent([
        slot(600, true),
        slot(600, false, false),
        slot(600, false, false),
      ]),
    ).toBe(100);
  });

  it("발전 가능 시간이 없으면 null", () => {
    expect(availabilityPercent([slot(10, false)])).toBeNull();
    expect(availabilityPercent([])).toBeNull();
  });
});

describe("이력 조회 기간 (HIS-001)", () => {
  it("시작일 0시부터 종료일 다음 날 0시 전까지", () => {
    expect(parseDateRange("2026-11-04", "2026-12-03")).toEqual({
      from: D(2026, 11, 4),
      to: D(2026, 12, 4),
    });
  });

  it("형식이 틀리거나 시작이 끝보다 늦으면 invalid, 1년을 넘으면 too_long", () => {
    expect(parseDateRange("2026-12-04", "2026-12-03")).toBe("invalid");
    expect(parseDateRange("2026-12", "2026-12-03")).toBe("invalid");
    // 2025-12-03 ~ 2026-12-03은 366일
    expect(parseDateRange("2025-12-03", "2026-12-03")).toEqual({
      from: D(2025, 12, 3),
      to: D(2026, 12, 4),
    });
    expect(parseDateRange("2025-12-02", "2026-12-03")).toBe("too_long");
  });
});
