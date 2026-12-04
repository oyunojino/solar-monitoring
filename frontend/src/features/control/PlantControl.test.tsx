import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { PlantControl } from "./PlantControl";

vi.mock("@/components/charts/EnergyBarChart", () => ({ default: () => null }));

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
