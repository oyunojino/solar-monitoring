import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { AlarmHistory } from "./AlarmHistory";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/history",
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
  return renderWithProviders(<AlarmHistory />);
}

const BASE = "tab=alarm&from=2026-11-04&to=2026-12-03";

describe("알람 이력 (HIS-001)", () => {
  it("처음 들어오면 최근 30일 알람 이력으로 주소를 맞춘다", async () => {
    renderPage("");
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(`/history?${BASE}`, {
        scroll: false,
      }),
    );
  });

  it("발생 시각, 등급, 발전소, 유형, 대상·내용, 확인을 최신순 20건씩", async () => {
    renderPage(BASE);
    const table = await screen.findByRole("table", { name: "알람 이력" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(21);
    expect(
      within(rows[0])
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["발생 시각", "등급", "발전소", "유형", "대상·내용", "확인"]);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual([
      "12.03 11:30:00",
      "긴급",
      "바람골발전소",
      "계통 이상",
      "정전 감지",
      "미확인",
    ]);
    expect(
      screen.getByText(/^한 페이지 20건 · 전체 \d+건 · 1 \/ \d+$/),
    ).toBeInTheDocument();
  });

  it("미확인 조건(알림 버튼에서 들어온 경우)", async () => {
    renderPage(`${BASE}&ack=unacked`);
    const table = await screen.findByRole("table", { name: "알람 이력" });
    const acks = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[5].textContent);
    expect(acks.length).toBeGreaterThan(0);
    expect(new Set(acks)).toEqual(new Set(["미확인"]));
    expect(screen.getByRole("combobox", { name: "확인 여부" })).toHaveValue(
      "unacked",
    );
  });

  it("조건을 바꾸고 [조회]를 누르면 1페이지부터 다시 본다", async () => {
    const user = userEvent.setup();
    renderPage(`${BASE}&page=2`);
    await screen.findByRole("table", { name: "알람 이력" });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "발전소" }),
      "p-deulnyeok",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "유형" }),
      "comm_loss",
    );
    expect(nav.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      `/history?${BASE}&plant=p-deulnyeok&type=comm_loss`,
      { scroll: false },
    );
  });

  it("다음 페이지", async () => {
    const user = userEvent.setup();
    renderPage(BASE);
    await screen.findByRole("table", { name: "알람 이력" });
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(nav.push).toHaveBeenCalledWith(`/history?${BASE}&page=2`, {
      scroll: false,
    });
  });

  it("고객은 본인 발전소의 알람 이력만 보고 제어 이력 탭이 없다", async () => {
    renderPage(BASE, "customer");
    const table = await screen.findByRole("table", { name: "알람 이력" });
    const plants = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[2].textContent);
    expect(new Set(plants).size).toBeGreaterThan(0);
    for (const p of plants) expect(["나래1발전소", "강변발전소"]).toContain(p);
    expect(
      screen.queryByRole("tab", { name: "제어 이력" }),
    ).not.toBeInTheDocument();
    expect(
      screen
        .getByRole("combobox", { name: "발전소" })
        .querySelectorAll("option"),
    ).toHaveLength(3);
  });
});
