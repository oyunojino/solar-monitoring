import { describe, expect, it } from "vitest";
import { loginPathFor, safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it.each([
    ["/realtime", "/realtime"],
    ["/admin/plants?tab=1", "/admin/plants?tab=1"],
    [null, "/dashboard"],
    ["", "/dashboard"],
    ["https://evil.example", "/dashboard"],
    ["//evil.example", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["/login", "/dashboard"],
    ["/login?next=/x", "/dashboard"],
  ])("%s → %s", (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });

  it("로그인 경로에 원래 경로를 담는다", () => {
    expect(loginPathFor("/control?inv=1")).toBe(
      "/login?next=%2Fcontrol%3Finv%3D1",
    );
  });
});
