import { describe, expect, it } from "vitest";
import { energyShare } from "./InverterHistoryTable";

describe("발전량 비교 막대", () => {
  it("가장 많이 발전한 인버터를 100%로", () => {
    expect(energyShare(50, 200)).toBe(25);
    expect(energyShare(200, 200)).toBe(100);
    expect(energyShare(10, 0)).toBe(0);
  });
});
