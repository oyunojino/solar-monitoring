import { describe, expect, it } from "vitest";
import type { InverterRealtime, InverterStatus } from "@/api/types";
import { inverterSummary } from "./InverterTable";

const inv = (status: InverterStatus) => ({ status }) as InverterRealtime;

describe("인버터 상태 요약", () => {
  it("정상 먼저, 그다음 심각한 순, 0대는 뺀다", () => {
    expect(
      inverterSummary([
        inv("old"),
        inv("ok"),
        inv("low_generation"),
        inv("ok"),
        inv("fault"),
        inv("stopped"),
      ]),
    ).toBe("정상 2 · 고장 1 · 발전 저하 1 · 정지 1 · OLD 1");
    expect(inverterSummary([inv("comm_loss")])).toBe("통신 두절 1");
  });
});
