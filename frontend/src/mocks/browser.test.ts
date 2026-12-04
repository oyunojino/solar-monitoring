import { describe, expect, it, vi } from "vitest";

vi.mock("msw/browser", () => ({ setupWorker: () => ({ start: vi.fn() }) }));
const { isWorkerUpdateRace } = await import("./browser");

describe("가짜 API 워커 갱신 경쟁 오류", () => {
  it("워커 갱신 실패만 걸러 낸다", () => {
    expect(
      isWorkerUpdateRace(
        new TypeError(
          "Failed to update a ServiceWorker for scope ('http://localhost:3000/') with script ('http://localhost:3000/mockServiceWorker.js'): Not found",
        ),
      ),
    ).toBe(true);
    expect(isWorkerUpdateRace(new Error("Failed to fetch"))).toBe(false);
    expect(isWorkerUpdateRace("mockServiceWorker.js")).toBe(false);
  });
});
