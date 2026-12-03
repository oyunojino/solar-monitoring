import { describe, expect, it } from "vitest";
import { occurredAtText } from "./labels";

describe("최대출력 발생 시각", () => {
  it('"N시 M분 발생", 없으면 "발생 없음"', () => {
    expect(occurredAtText(new Date(2026, 11, 3, 10, 40).toISOString())).toBe(
      "10시 40분 발생",
    );
    expect(occurredAtText(new Date(2026, 11, 3, 9, 5).toISOString())).toBe(
      "9시 5분 발생",
    );
    expect(occurredAtText(null)).toBe("발생 없음");
  });
});
