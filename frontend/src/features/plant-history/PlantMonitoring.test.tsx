import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { PlantMonitoring } from "./PlantMonitoring";

vi.mock("@/features/realtime/EnergyBarChart", () => ({ default: () => null }));

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/plants",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  nav.search = "";
  nav.replace.mockReset();
  nav.push.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => {
  vi.useRealTimers();
});

function renderPage(
  search: string,
  role: "admin" | "operator" | "customer" = "admin",
) {
  loginAs(role);
  nav.search = search;
  return renderWithProviders(<PlantMonitoring />);
}

describe("조회 조건 (PMON-001)", () => {
  it("처음 들어오면 첫 발전소, 일간, 오늘로 주소를 맞춘다", async () => {
    renderPage("");
    expect(
      await screen.findByRole("combobox", { name: "발전소 선택" }),
    ).toHaveValue("p-noeul");
    expect(screen.getByRole("button", { name: "일간" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("조회 날짜")).toHaveValue("2026-12-03");
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/plants?plant=p-noeul&unit=day&date=2026-12-03",
        {
          scroll: false,
        },
      ),
    );
  });

  it("조건을 바꾸고 [조회]를 눌러야 반영한다", async () => {
    const user = userEvent.setup();
    renderPage("plant=p-haessal1&unit=day&date=2026-12-03", "operator");
    await user.click(await screen.findByRole("button", { name: "월간" }));
    expect(screen.getByRole("combobox", { name: "조회 연도" })).toHaveValue(
      "2026",
    );
    expect(screen.getByRole("combobox", { name: "조회 월" })).toHaveValue("12");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "조회 월" }),
      "11",
    );
    expect(nav.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/plants?plant=p-haessal1&unit=month&date=2026-11",
      {
        scroll: false,
      },
    );
  });

  it("연도·월 선택지는 설치일부터 오늘까지", async () => {
    const user = userEvent.setup();
    renderPage("plant=p-saebyeok&unit=month&date=2026-12");
    const year = await screen.findByRole("combobox", { name: "조회 연도" });
    expect([...(year as HTMLSelectElement).options].map((o) => o.text)).toEqual(
      ["2026년", "2025년"],
    );
    await user.selectOptions(year, "2025");
    const months = screen.getByRole("combobox", {
      name: "조회 월",
    }) as HTMLSelectElement;
    expect([...months.options].map((o) => o.value)).toEqual([
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
    ]);
    expect(months).toHaveValue("12");
  });

  it("미래나 설치일 이전 날짜가 주소에 있으면 조회할 수 있는 날짜로 맞춘다", async () => {
    renderPage("plant=p-saebyeok&unit=year&date=2020");
    expect(
      await screen.findByRole("combobox", { name: "조회 연도" }),
    ).toHaveValue("2025");
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/plants?plant=p-saebyeok&unit=year&date=2025",
        {
          scroll: false,
        },
      ),
    );
  });
});
