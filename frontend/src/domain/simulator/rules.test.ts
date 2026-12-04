import { describe, expect, it } from "vitest";
import {
  checkDuration,
  commLossWindow,
  faultWindow,
  injectionStatus,
  targetName,
  typesFor,
} from "./rules";

const M = 60_000;

describe("이상 상황 주입 (SIM-002)", () => {
  it("지속 시간은 1~60분 정수", () => {
    expect(checkDuration(" 10 ")).toEqual({ ok: true, minutes: 10 });
    expect(checkDuration("")).toEqual({
      ok: false,
      error: "지속 시간을 입력하세요.",
    });
    for (const bad of ["0", "61", "1.5", "-3", "abc"])
      expect(checkDuration(bad)).toEqual({
        ok: false,
        error: "1~60분 사이 정수로 입력하세요.",
      });
    expect(checkDuration("60").ok).toBe(true);
  });

  it("대상별 유형: 장애는 인버터만", () => {
    expect(typesFor({ kind: "inverter", inverter: 4 })).toEqual([
      "fault",
      "delay",
      "duplicate",
    ]);
    expect(typesFor({ kind: "rtu" })).toEqual(["delay", "duplicate"]);
    expect(targetName({ kind: "inverter", inverter: 4 })).toBe("INV-04");
    expect(targetName({ kind: "rtu" }, "RTU-001")).toBe("RTU-001");
  });

  it("진행·종료", () => {
    expect(injectionStatus(10 * M, 9 * M)).toBe("running");
    expect(injectionStatus(10 * M, 10 * M)).toBe("ended");
  });
});

describe("알람 구간", () => {
  it("통신 두절: 멈추고 10분 뒤 발생, 돌아오고 10분 뒤 해제. 판정 전에 돌아오면 없음", () => {
    expect(commLossWindow(0, null)).toEqual({
      occurredMs: 10 * M,
      resolvedMs: null,
    });
    expect(commLossWindow(0, 30 * M)).toEqual({
      occurredMs: 10 * M,
      resolvedMs: 40 * M,
    });
    expect(commLossWindow(0, 10 * M)).toBeNull();
    expect(commLossWindow(0, 5 * M)).toBeNull();
  });

  it("장애: 시작에 발생, 끝나고 10분 뒤 해제", () => {
    expect(faultWindow(0, 5 * M)).toEqual({
      occurredMs: 0,
      resolvedMs: 15 * M,
    });
  });
});
