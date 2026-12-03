import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "./ThemeProvider";
import { ThemeToggle } from "./ThemeToggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    document.cookie = "theme=; path=/; max-age=0";
    delete document.documentElement.dataset.theme;
  });

  it("다크에서는 '화이트 모드로', 누르면 '다크 모드로'로 바뀐다", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider initialTheme="dark">
        <ThemeToggle />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "화이트 모드로" }));

    expect(
      screen.getByRole("button", { name: "다크 모드로" }),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.cookie).toContain("theme=light");
  });

  it("화이트에서 시작하면 '다크 모드로'를 보여 준다", () => {
    render(
      <ThemeProvider initialTheme="light">
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "다크 모드로" }),
    ).toBeInTheDocument();
  });

  it("Provider 밖에서 쓰면 오류를 낸다", () => {
    expect(() => render(<ThemeToggle />)).toThrow("ThemeProvider");
  });
});
