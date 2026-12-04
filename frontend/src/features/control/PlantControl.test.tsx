import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { requestControl } from "@/api/controls";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { renderWithProviders } from "@/test/render";
import { PlantControl } from "./PlantControl";

vi.mock("@/components/charts/TrendLineChart", () => ({ default: () => null }));

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/control",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  nav.replace.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => vi.useRealTimers());

function renderPage(search: string) {
  loginAs("operator");
  nav.search = search;
  return renderWithProviders(<PlantControl />);
}

describe("발전소 선택·위치·날씨 (CTL-003)", () => {
  it("발전소와 날씨, 마지막 업데이트를 보여 주고 첫 인버터를 주소에 맞춘다", async () => {
    renderPage("plant=p-haessal1");
    expect(
      await screen.findByText(/^전남 해남군 · .+ · 강수확률 \d+ %$/),
    ).toBeInTheDocument();
    expect(screen.getByText(/^마지막 업데이트/)).toHaveTextContent(
      "마지막 업데이트 11:55:12",
    );
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/control?plant=p-haessal1&inverter=p-haessal1-inv1",
        {
          scroll: false,
        },
      ),
    );
  });
});

describe("인버터 통신상태 (CTL-004)", () => {
  it("인버터마다 출력과 통신 상태(아이콘과 글자), 요약", async () => {
    renderPage("plant=p-deulnyeok&inverter=p-deulnyeok-inv1");
    const panel = await screen.findByRole("region", {
      name: "인버터 통신상태",
    });
    expect(panel).toHaveTextContent("정상 9 · OLD 1");
    const list = within(panel).getByRole("list", { name: "인버터 목록" });
    const items = within(list).getAllByRole("button");
    expect(items).toHaveLength(10);
    expect(items[0]).toHaveTextContent(/^INV-01[\d,]+\.\d kW통신 정상$/);
    expect(items[0]).toHaveAttribute("aria-pressed", "true");
    expect(items[2]).toHaveTextContent("INV-03-- kWOLD");
    expect(items[2].querySelector("svg")).not.toBeNull();
  });

  it("인버터를 고르면 주소를 바꾼다", async () => {
    const user = userEvent.setup();
    renderPage("plant=p-haessal1&inverter=p-haessal1-inv1");
    await user.click(await screen.findByRole("button", { name: /^INV-04/ }));
    expect(nav.replace).toHaveBeenCalledWith(
      "/control?plant=p-haessal1&inverter=p-haessal1-inv4",
      { scroll: false },
    );
  });
});

describe("인버터 운전 현황 (CTL-005)", () => {
  it("유효전력 kW(소수 첫째), 무효전력 kvar(소수 첫째), 역률(소수 셋째), 정격", async () => {
    renderPage("plant=p-haessal1&inverter=p-haessal1-inv2");
    const panel = await screen.findByRole("region", {
      name: "INV-02 운전 현황",
    });
    expect(panel).toHaveTextContent(/정격 99\.8 kW/);
    expect(panel).toHaveTextContent(/유효전력[\d,]+\.\dkW/);
    expect(panel).toHaveTextContent(/무효전력\d+\.\dkvar\+ 지상 · − 진상/);
    expect(panel).toHaveTextContent(/역률0\.999/);
  });

  it("OLD 인버터는 --", async () => {
    renderPage("plant=p-deulnyeok&inverter=p-deulnyeok-inv3");
    const panel = await screen.findByRole("region", {
      name: "INV-03 운전 현황",
    });
    expect(panel).toHaveTextContent(
      "유효전력--kW무효전력--kvar+ 지상 · − 진상역률--",
    );
  });
});

describe("운전 추이와 최근 제어 이력 (CTL-007, HIS-001)", () => {
  it("유효전력·무효전력·역률 추이를 요약과 표로 보여 준다", async () => {
    renderPage("plant=p-haessal1&inverter=p-haessal1-inv1");
    const panel = await screen.findByRole("region", {
      name: "운전 추이와 제어 이력",
    });
    const charts = within(panel).getAllByRole("img");
    expect(
      charts.map((c) => c.getAttribute("aria-label")!.split(":")[0]),
    ).toEqual([
      "유효전력 최근 1시간",
      "무효전력 최근 1시간",
      "역률 최근 1시간",
    ]);
    expect(panel).toHaveTextContent("가로축 10:55 ~ 11:55 · 5분 간격");
    const table = within(panel).getByRole("table", {
      name: "최근 1시간 운전 추이",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(14);
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["시각", "유효전력(kW)", "무효전력(kvar)", "역률"]);
  });

  it("OLD 인버터는 수신된 데이터가 없다고 알린다", async () => {
    renderPage("plant=p-deulnyeok&inverter=p-deulnyeok-inv3");
    const panel = await screen.findByRole("region", {
      name: "운전 추이와 제어 이력",
    });
    expect(panel).toHaveTextContent("-- 수신된 데이터가 없습니다.");
  });

  it("제어 이력 탭은 선택 인버터의 최근 10건, 전체 이력으로 연결", async () => {
    loginAs("operator");
    controlOutcomeSettings.force = "failure";
    controlOutcomeSettings.delayMs = [0, 0];
    await requestControl({
      inverterId: "p-haessal1-inv1",
      item: "active_power",
      setting: { kind: "percent", value: 70 },
    });
    controlOutcomeSettings.force = null;
    controlOutcomeSettings.delayMs = [2000, 4000];

    const user = userEvent.setup();
    renderPage("plant=p-haessal1&inverter=p-haessal1-inv1");
    const panel = await screen.findByRole("region", {
      name: "운전 추이와 제어 이력",
    });
    await user.click(
      within(panel).getByRole("tab", { name: "제어 이력 (최근 10건)" }),
    );
    const table = await within(panel).findByRole("table", {
      name: "제어 이력",
    });
    const rows = within(table).getAllByRole("row");
    expect(rows.length).toBeLessThanOrEqual(11);
    expect(
      within(rows[0]).queryByRole("columnheader", { name: "대상" }),
    ).not.toBeInTheDocument();
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["12.03 12:00:00", "이운영", "유효전력", "70 %", "실패"]);
    expect(
      within(panel).getByRole("link", { name: "전체 이력 보기" }),
    ).toHaveAttribute(
      "href",
      "/history?tab=control&plant=p-haessal1&inverter=p-haessal1-inv1",
    );
  });
});
