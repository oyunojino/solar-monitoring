import { describe, expect, it } from "vitest";
import { IDLE, observe, trackAlarms } from "./alarm";

const t = (minute: number) => new Date(2026, 11, 3, 10, minute);
/** 5분 간격 관찰. "x"는 이상, "."은 정상 */
const series = (pattern: string, start = 0) =>
  [...pattern].map((c, i) => ({ at: t(start + i * 5), abnormal: c === "x" }));

describe("알람 발생·해제 (ALM-001, ALM-004)", () => {
  it("이상이 되면 발생하고, 해제 전에는 중복 생성하지 않는다", () => {
    expect(trackAlarms(series("..xxxx"))).toEqual([
      { occurredAt: t(10), resolvedAt: null },
    ]);
  });

  it("정상 상태가 10분 유지되면 해제한다", () => {
    // 10:05 이상, 10:10 정상 시작, 10:20에 10분 유지
    expect(trackAlarms(series(".x...."))).toEqual([
      { occurredAt: t(5), resolvedAt: t(20) },
    ]);
  });

  it("10분이 되기 전에 다시 이상이면 해제하지 않고 같은 알람을 유지한다", () => {
    expect(trackAlarms(series("x.x..x"))).toEqual([
      { occurredAt: t(0), resolvedAt: null },
    ]);
  });

  it("해제된 뒤 다시 이상이면 새 알람", () => {
    expect(trackAlarms(series("x...x"))).toEqual([
      { occurredAt: t(0), resolvedAt: t(15) },
      { occurredAt: t(20), resolvedAt: null },
    ]);
  });

  it("관찰 간격이 길어도 정상 시작부터 10분이 지나면 해제", () => {
    const r1 = observe(IDLE, true, t(0));
    const r2 = observe(r1.state, false, t(1));
    expect(r2.event).toBeNull();
    const r3 = observe(r2.state, false, t(30));
    expect(r3.event).toEqual({ kind: "resolved", occurredAt: t(0), at: t(30) });
  });

  it("9분 59초는 아직 해제하지 않는다", () => {
    const r1 = observe(IDLE, true, t(0));
    const r2 = observe(r1.state, false, t(5));
    const r3 = observe(r2.state, false, new Date(t(14).getTime() + 59_000));
    expect(r3.event).toBeNull();
  });
});
