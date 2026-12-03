import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { RealtimeMonitoring } from "./RealtimeMonitoring";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/realtime",
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  nav.search = "";
  nav.replace.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => {
  vi.useRealTimers();
});

const plantSelect = () =>
  screen.findByRole("combobox", { name: "발전소 선택" });

describe("발전소 선택 (MON-004)", () => {
  it("처음 들어오면 목록 맨 위(이름순) 발전소를 고르고 주소에 남긴다", async () => {
    loginAs("admin");
    renderWithProviders(<RealtimeMonitoring />);

    expect(await plantSelect()).toHaveValue("p-noeul");
    expect(
      screen.getByRole("option", { name: "노을발전소 · 998.4 kW" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/realtime?plant=p-noeul", {
        scroll: false,
      }),
    );
  });

  it("주소의 발전소(대시보드 링크)를 고른다", async () => {
    loginAs("admin");
    nav.search = "plant=p-baramgol";
    renderWithProviders(<RealtimeMonitoring />);

    expect(await plantSelect()).toHaveValue("p-baramgol");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("볼 수 없는 발전소가 주소에 있으면 맨 위 발전소로 바꾼다", async () => {
    loginAs("customer");
    nav.search = "plant=p-baramgol";
    renderWithProviders(<RealtimeMonitoring />);

    expect(await plantSelect()).toHaveValue("p-gangbyeon");
  });

  it("다른 발전소를 고르면 주소를 바꾼다", async () => {
    loginAs("operator");
    const user = userEvent.setup();
    renderWithProviders(<RealtimeMonitoring />);

    await user.selectOptions(await plantSelect(), "p-haessal2");
    expect(nav.replace).toHaveBeenLastCalledWith("/realtime?plant=p-haessal2", {
      scroll: false,
    });
  });
});

describe("위치·날씨 (MON-005)", () => {
  it("시도 시군구, 날씨, 온도, 강수확률, 마지막 업데이트(시분초)", async () => {
    loginAs("admin");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<RealtimeMonitoring />);

    expect(
      await screen.findByText(
        /^전남 해남군 · .+ · -?\d+\.\d ℃ · 강수확률 \d+ %$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("11:55:12")).toBeInTheDocument();
  });
});
