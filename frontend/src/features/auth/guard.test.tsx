import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { restoreSession } from "@/api/auth";
import { getAccessToken, setAccessToken } from "@/api/token";
import { AppShell } from "@/components/layout";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { AuthGate } from "./AuthGate";

const nav = vi.hoisted(() => ({ pathname: "/dashboard", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace }),
}));

function renderApp() {
  window.history.replaceState(null, "", nav.pathname);
  return renderWithProviders(
    <AuthGate>
      <AppShell>화면 내용</AppShell>
    </AuthGate>,
  );
}

beforeEach(() => {
  nav.pathname = "/dashboard";
  nav.replace.mockReset();
});

describe("로그인 확인 (AUTH-002)", () => {
  it("로그인하지 않았으면 원래 경로를 담아 로그인 화면으로 보낸다", async () => {
    nav.pathname = "/realtime";
    renderApp();

    expect(screen.getByRole("status")).toHaveTextContent("로그인 확인 중");
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Frealtime"),
    );
    expect(screen.queryByText("화면 내용")).not.toBeInTheDocument();
  });

  it("새로고침으로 액세스 토큰이 없어도 세션이 남아 있으면 되살린다", async () => {
    loginAs("operator");
    setAccessToken(null);
    renderApp();

    expect(await screen.findByText("화면 내용")).toBeInTheDocument();
    expect(await screen.findByText("운영자 계정")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

/** 기능 정의서 권한 표 기준. 고객: 제어·IV 스캔·포인트·RTU 불가, 시스템 관리는 관리자만 */
const ROUTES = [
  ["/dashboard", "YYY"],
  ["/realtime", "YYY"],
  ["/plants", "YYY"],
  ["/mlpe", "YYY"],
  ["/control", "YYN"],
  ["/iv-scan", "YYN"],
  ["/history", "YYY"],
  ["/points", "YYN"],
  ["/rtu", "YYN"],
  ["/admin/plants", "YYY"],
  ["/system", "YNN"],
  ["/mypage", "YYY"],
] as const;
const ROLES = ["admin", "operator", "customer"] as const;

describe("권한별 라우팅 (AUTH-002)", () => {
  const cases = ROUTES.flatMap(([path, allow]) =>
    ROLES.map((role, i) => [role, path, allow[i] === "Y"] as const),
  );

  it.each(cases.filter(([, , ok]) => !ok))(
    "%s가 %s에 들어오면 접근 권한이 없다고 알리고 메뉴에도 없다",
    async (role, path) => {
      loginAs(role);
      nav.pathname = path;
      renderApp();

      expect(
        await screen.findByText("접근 권한이 없습니다."),
      ).toBeInTheDocument();
      expect(screen.queryByText("화면 내용")).not.toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "통합 대시보드로 이동" }),
      ).toHaveAttribute("href", "/dashboard");
      const nav_ = screen.getByRole("navigation", { name: "주 메뉴" });
      expect(nav_.querySelector(`a[href="${path}"]`)).toBeNull();
    },
  );

  it.each(cases.filter(([, , ok]) => ok))(
    "%s는 %s를 볼 수 있고 메뉴에도 있다",
    async (role, path) => {
      loginAs(role);
      nav.pathname = path;
      renderApp();

      expect(await screen.findByText("화면 내용")).toBeInTheDocument();
      const nav_ = screen.getByRole("navigation", { name: "주 메뉴" });
      expect(nav_.querySelector(`a[href="${path}"]`)).not.toBeNull();
    },
  );
});

describe("로그아웃", () => {
  it("토큰과 세션을 지우고 로그인 화면으로 간다", async () => {
    loginAs("admin");
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole("button", { name: "로그아웃" }));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login"));
    expect(getAccessToken()).toBeNull();
    expect(await restoreSession()).toBe(false);
  });
});

describe("사용 중 로그인 해제", () => {
  it("토큰 갱신까지 실패하면 로그인 화면으로 보낸다", async () => {
    const me = loginAs("admin");
    const user = userEvent.setup();
    nav.pathname = "/history";
    renderApp();
    const select = await screen.findByRole("combobox", { name: "사업자 선택" });

    // 세션이 만료된 상태에서 다음 요청이 401을 받는 경우
    localStorage.removeItem("mock:refresh-session");
    setAccessToken(`mock-access.${me.id}.0`);
    await user.selectOptions(select, "biz-narae");

    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fhistory"),
    );
  });
});
