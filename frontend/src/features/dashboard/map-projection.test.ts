import { describe, expect, it } from "vitest";
import { toMapPercent } from "./map-projection";

describe("간략 지도 투영", () => {
  it("서쪽은 왼쪽, 북쪽은 위쪽에 놓인다", () => {
    const west = toMapPercent(36.5, 126.5);
    const east = toMapPercent(36.5, 129.0);
    const north = toMapPercent(38.0, 127.5);
    const south = toMapPercent(34.5, 127.5);
    expect(west.left).toBeLessThan(east.left);
    expect(north.top).toBeLessThan(south.top);
  });

  it("남한 범위의 좌표는 지도 안(0~100%)에 들어온다", () => {
    for (const [lat, lng] of [
      [33.2, 126.3],
      [38.6, 128.35],
      [35.1, 129.05],
      [36.75, 126.2],
    ]) {
      const { left, top } = toMapPercent(lat, lng);
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(100);
      expect(top).toBeGreaterThan(0);
      expect(top).toBeLessThan(100);
    }
  });
});
