import { beforeEach, describe, expect, it } from "vitest";
import { createThemeStore } from "./theme-store";

describe("테마 스토어", () => {
  beforeEach(() => {
    document.cookie = "theme=; path=/; max-age=0";
    delete document.documentElement.dataset.theme;
  });

  it("서버에서 받은 초기 테마로 시작한다", () => {
    expect(createThemeStore("light").getState().theme).toBe("light");
  });

  it("전환하면 상태, html 속성, 쿠키가 함께 바뀐다", () => {
    const store = createThemeStore("dark");

    store.getState().toggleTheme();
    expect(store.getState().theme).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.cookie).toContain("theme=light");

    store.getState().toggleTheme();
    expect(store.getState().theme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
  });

  it("스토어끼리 상태를 공유하지 않는다", () => {
    const a = createThemeStore("dark");
    const b = createThemeStore("dark");

    a.getState().setTheme("light");
    expect(b.getState().theme).toBe("dark");
  });
});
