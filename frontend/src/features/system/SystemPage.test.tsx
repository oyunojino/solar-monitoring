import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { SystemPage } from "./SystemPage";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/system",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  nav.search = "plant=p-haessal2";
  nav.replace.mockReset();
  useBusinessSelection.setState({ selectedId: null });
  loginAs("admin");
});
afterEach(() => vi.useRealTimers());

const settings = () =>
  screen.findByRole("region", { name: "가상 발전소 설정" });

describe("시스템 관리: 시뮬레이터 (SIM-001 ~ 003)", () => {
  it("시뮬레이터 탭만, 발전소 설정과 설비 구성, 주기 고정, 실행 중", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SystemPage />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "시뮬레이터",
    ]);
    const s = await settings();
    expect(
      within(s).getByRole("combobox", { name: "가상 발전소" }),
    ).toHaveValue("p-haessal2");
    expect(s).toHaveTextContent("인버터 5 · RTU-002 · 일사량계 1");
    expect(s).toHaveTextContent("300초(5분)");
    expect(within(s).getByRole("combobox", { name: "날씨 조건" })).toHaveValue(
      "auto",
    );
    expect(s).toHaveTextContent("실행 중");
    await user.selectOptions(
      within(s).getByRole("combobox", { name: "가상 발전소" }),
      "p-haessal1",
    );
    expect(nav.replace).toHaveBeenCalledWith("/system?plant=p-haessal1", {
      scroll: false,
    });
  });

  it("정지는 확인 후, 정지 중 주입은 거절, 다시 시작", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SystemPage />);
    const s = await settings();
    await user.click(
      within(s).getByRole("button", { name: "시뮬레이터 정지" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "정지" }),
    );
    expect(
      await within(s).findByText("✓ 시뮬레이터를 정지했습니다: 햇살2발전소"),
    ).toBeInTheDocument();
    expect(
      await within(s).findByRole("button", { name: "시뮬레이터 시작" }),
    ).toBeInTheDocument();
    expect(s).toHaveTextContent("데이터 생성 멈춤 · 12:00:00에 정지");

    const form = screen.getByRole("form", { name: "이상 상황 주입" });
    await user.click(within(form).getByRole("button", { name: "주입 실행" }));
    expect(
      await screen.findByText("! 시뮬레이터를 먼저 시작하세요."),
    ).toBeInTheDocument();

    await user.click(
      within(s).getByRole("button", { name: "시뮬레이터 시작" }),
    );
    expect(
      await within(s).findByRole("button", { name: "시뮬레이터 정지" }),
    ).toBeInTheDocument();
  });

  it("주입: 대상·유형·지속 시간, 이력에 진행으로", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SystemPage />);
    const form = await screen.findByRole("form", { name: "이상 상황 주입" });
    const target = within(form).getByRole("combobox", { name: "대상" });
    expect(
      within(target)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "INV-01",
      "INV-02",
      "INV-03",
      "INV-04",
      "INV-05",
      "RTU-002",
    ]);
    await user.selectOptions(target, "rtu");
    const type = within(form).getByRole("combobox", { name: "유형" });
    expect(
      within(type)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["지연", "중복 데이터"]);
    await user.selectOptions(target, "inv-4");
    await user.selectOptions(type, "fault");
    const minutes = within(form).getByRole("textbox", {
      name: "지속 시간 (분)",
    });
    await user.clear(minutes);
    await user.type(minutes, "61");
    await user.click(within(form).getByRole("button", { name: "주입 실행" }));
    expect(minutes).toHaveAccessibleDescription(
      "1~60분 사이 정수로 입력하세요.",
    );
    await user.clear(minutes);
    await user.type(minutes, "15");
    await user.click(within(form).getByRole("button", { name: "주입 실행" }));
    expect(
      await screen.findByText("✓ 주입했습니다: INV-04 장애, 12:15까지"),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "주입 이력" });
    await waitFor(() =>
      expect(within(table).getAllByRole("row")[1].textContent).toBe(
        "12:00:00햇살2발전소INV-04장애12:15:00진행김관리",
      ),
    );
  });
});
