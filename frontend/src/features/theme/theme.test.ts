import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  oppositeTheme,
  parseTheme,
  persistTheme,
} from "./theme";

function clearThemeCookie() {
  document.cookie = "theme=; path=/; max-age=0";
}

describe("parseTheme", () => {
  it("저장된 값이 dark나 light면 그대로 쓴다", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });

  it("저장된 값이 없으면 다크가 기본값이다", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(parseTheme(undefined)).toBe("dark");
  });

  it("알 수 없는 값이면 다크로 되돌린다", () => {
    expect(parseTheme("blue")).toBe("dark");
    expect(parseTheme("")).toBe("dark");
    expect(parseTheme("LIGHT")).toBe("dark");
  });
});

describe("oppositeTheme", () => {
  it("반대 테마를 돌려준다", () => {
    expect(oppositeTheme("dark")).toBe("light");
    expect(oppositeTheme("light")).toBe("dark");
  });
});

describe("persistTheme", () => {
  beforeEach(() => {
    clearThemeCookie();
    delete document.documentElement.dataset.theme;
  });

  it("html의 data-theme을 바꾸고 쿠키에 저장한다", () => {
    persistTheme("light");

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.cookie).toContain("theme=light");
  });
});
