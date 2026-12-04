import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { setAccessToken } from "@/api/token";
import { resetAdmin } from "@/mocks/data/admin";
import { resetDb } from "@/mocks/data/db";
import { server } from "@/mocks/node";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDb();
  resetAdmin();
  setAccessToken(null);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
