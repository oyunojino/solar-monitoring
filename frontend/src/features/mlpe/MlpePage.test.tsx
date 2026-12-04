import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { server } from "@/mocks/node";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { MlpePage } from "./MlpePage";

vi.mock("@/components/charts/TrendLineChart", () => ({ default: () => null }));
vi.mock("@/components/charts/EnergyBarChart", () => ({ default: () => null }));

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mlpe",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  nav.replace.mockReset();
  nav.push.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => vi.useRealTimers());

const summary = () => screen.findByRole("region", { name: "MLPE 요약" });

describe("MLPE 실시간 (MLPE-004 ~ 007)", () => {
  it("요약, 구역별 타일(정격 대비 %), 저발전 표시, 주소를 실제 조건으로 맞춘다", async () => {
    loginAs("operator");
    nav.search = "";
    renderWithProviders(<MlpePage />);
    const s = await summary();
    expect(s).toHaveTextContent("모듈 개수48개2개 구역");
    expect(s).toHaveTextContent("계측 시간11:55:00마지막 계측");
    expect(s).toHaveTextContent(/일일 총발전량\d+\.\dkWh금일/);
    expect(s).toHaveTextContent(/현재 출력량\d+\.\dkW갱신 주기 1분/);
    expect(s).toHaveTextContent("저발전 모듈3개구역 평균의 70% 미만");
    const zoneA = screen.getByRole("group", { name: "A구역" });
    expect(within(zoneA).getAllByRole("button")).toHaveLength(24);
    expect(
      within(zoneA).getByRole("button", { name: /^M01, 스트링 1, \d+\.\d%$/ }),
    ).toHaveAttribute("aria-pressed", "true");
    const low = within(zoneA).getByRole("button", {
      name: /^M07, 스트링 1, \d+\.\d%, 출력 낮음$/,
    });
    expect(low).toHaveTextContent(/▼\d+\.\d%/);
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/mlpe?tab=realtime&plant=p-haessal2&module=M01",
        { scroll: false },
      ),
    );
  });

  it("스트링 필터: 그 스트링 모듈만, 자리는 빈 칸으로 남긴다", async () => {
    loginAs("operator");
    nav.search = "tab=realtime&plant=p-haessal2&string=2&module=M01";
    renderWithProviders(<MlpePage />);
    await summary();
    const zoneA = screen.getByRole("group", { name: "A구역" });
    expect(
      within(zoneA)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")!.slice(0, 3)),
    ).toEqual(
      Array.from({ length: 8 }, (_, k) => `M${String(k + 9).padStart(2, "0")}`),
    );
    expect(
      within(screen.getByRole("group", { name: "B구역" })).queryAllByRole(
        "button",
      ),
    ).toHaveLength(0);
    // 필터를 바꿔도 요약은 발전소 전체
    expect(await summary()).toHaveTextContent("모듈 개수48개");
    expect(screen.getByRole("combobox", { name: "스트링" })).toHaveValue("2");
  });

  it("모듈을 고르면 주소에 남기고, 차트를 숨길 수 있다", async () => {
    const user = userEvent.setup();
    loginAs("operator");
    nav.search = "tab=realtime&plant=p-haessal2&module=M01";
    renderWithProviders(<MlpePage />);
    await summary();
    await user.click(screen.getByRole("button", { name: /^M10,/ }));
    expect(nav.replace).toHaveBeenCalledWith(
      "/mlpe?tab=realtime&plant=p-haessal2&module=M10",
      { scroll: false },
    );
    const toggle = screen.getByRole("button", { name: "차트 숨기기" });
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "차트 표시" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("MLPE 이력 (MLPE-001 ~ 003, 007)", () => {
  it("기간 총발전량, 타일은 kWh 소수 둘째, 최고·저발전", async () => {
    loginAs("admin");
    nav.search =
      "tab=history&plant=p-haessal2&unit=day&date=2026-12-02&module=M01";
    renderWithProviders(<MlpePage />);
    const s = await summary();
    expect(s).toHaveTextContent(/총발전량[\d,]+\.\dkWh2026\.12\.02/);
    expect(s).toHaveTextContent(/최고 발전 모듈M\d\d\d+\.\d\d kWh/);
    expect(s).not.toHaveTextContent("현재 출력량");
    expect(
      screen.getByRole("button", { name: /^M01, 스트링 1, \d+\.\d\d$/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /^M15, 스트링 2, \d+\.\d\d, 출력 낮음$/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "조회 단위" }),
    ).toBeInTheDocument();
  });

  it("탭과 조회 단위를 바꾸면 주소로", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search = "tab=realtime&plant=p-haessal2&module=M03";
    renderWithProviders(<MlpePage />);
    await summary();
    await user.click(screen.getByRole("tab", { name: "이력" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/mlpe?tab=history&plant=p-haessal2&unit=day&date=2026-12-03&module=M03",
      { scroll: false },
    );
  });
});

describe("MLPE 발전소", () => {
  it("고객은 본인 MLPE 발전소(강변)를 본다", async () => {
    loginAs("customer");
    nav.search = "";
    renderWithProviders(<MlpePage />);
    await summary();
    expect(
      screen.getByRole("combobox", { name: "발전소 선택" }),
    ).toHaveDisplayValue(/^강변발전소/);
    expect(screen.getByRole("group", { name: "C구역" })).toBeInTheDocument();
  });

  it("MLPE 발전소가 없으면 안내", async () => {
    server.use(http.get("*/api/mlpe/plants", () => Response.json([])));
    loginAs("admin");
    renderWithProviders(<MlpePage />);
    expect(
      await screen.findByText("MLPE가 설치된 발전소가 없습니다."),
    ).toBeInTheDocument();
  });
});
