import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { AppShell } from "./AppShell";

const navigation = vi.hoisted(() => ({ pathname: "/realtime" }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: vi.fn() }),
}));

describe("AppShell", () => {
  beforeEach(() => {
    navigation.pathname = "/realtime";
    loginAs("admin");
  });

  it("현재 메뉴를 aria-current로 표시하고 제목으로 보여 준다", async () => {
    renderWithProviders(<AppShell>내용</AppShell>);
    const nav = screen.getByRole("navigation", { name: "주 메뉴" });

    expect(
      within(nav).getByRole("link", { name: "실시간 모니터링" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "통합 대시보드" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      screen.getByRole("heading", { level: 1, name: "실시간 모니터링" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("내용")).toBeInTheDocument();
  });

  it("관리자는 관리 메뉴와 계정 이름을 본다", async () => {
    renderWithProviders(<AppShell>내용</AppShell>);

    expect(await screen.findByText("관리자 계정")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "시스템 관리" }),
    ).toBeInTheDocument();
  });

  it("고객은 제어·관리 메뉴를 보지 못한다", async () => {
    loginAs("customer");
    renderWithProviders(<AppShell>내용</AppShell>);

    expect(await screen.findByText("고객 계정")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "발전소 제어" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "시스템 관리" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "마이페이지" }),
    ).toBeInTheDocument();
  });

  it("본문 바로가기 링크가 있다", () => {
    renderWithProviders(<AppShell>내용</AppShell>);
    expect(screen.getByRole("link", { name: "본문 바로가기" })).toHaveAttribute(
      "href",
      "#main",
    );
  });
});
