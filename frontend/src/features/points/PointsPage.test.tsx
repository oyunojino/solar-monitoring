import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { parsePointFilter, toPointSearch } from "./conditions";
import { PointsPage } from "./PointsPage";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/points",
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

describe("포인트 조회 조건 주소", () => {
  it("읽고 쓴다. 모르는 상태와 빈 조건은 뺀다", () => {
    expect(
      parsePointFilter(
        new URLSearchParams("device=p-a-inv1&status=bad&q=%20전압%20"),
      ),
    ).toEqual({
      deviceId: "p-a-inv1",
      status: "",
      q: "전압",
    });
    expect(toPointSearch("p-a", { deviceId: "", status: "old", q: " " })).toBe(
      "plant=p-a&status=old",
    );
  });
});

describe("설비 포인트 (PNT-001)", () => {
  it("포인트명, 현재값, 단위, 수신 시각, 상태(아이콘과 글자)", async () => {
    loginAs("admin");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PointsPage />);
    const table = await screen.findByRole("table", { name: "설비별 포인트" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["설비", "포인트명", "현재값", "단위", "수신 시각", "상태"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(1 + 111);
    expect(screen.getByText("111개 포인트")).toBeInTheDocument();
    const cells = within(rows[1])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells[0]).toBe("INV-01");
    expect(cells[1]).toBe("유효전력");
    expect(cells[2]).toMatch(/^\d+\.\d$/);
    expect(cells[3]).toBe("kW");
    expect(cells[4]).toMatch(/^11:5\d:\d\d$/);
    expect(cells[5]).toBe("정상");
    expect(
      within(rows[1]).getAllByRole("cell")[5].querySelector("svg"),
    ).not.toBeNull();
    expect(within(rows[3]).getAllByRole("cell")[2].textContent).toMatch(
      /^\d{3}$/,
    );
    expect(
      within(rows.at(-1)!)
        .getAllByRole("cell")
        .map((c) => c.textContent)
        .slice(0, 2),
    ).toEqual(["일사량계", "경사면 일사량"]);
  });

  it("조건은 [조회]를 눌러야 주소에 반영된다", async () => {
    const user = userEvent.setup();
    loginAs("operator");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PointsPage />);
    await screen.findByRole("table", { name: "설비별 포인트" });
    await screen.findByRole("option", { name: "INV-02" });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "설비" }),
      "p-haessal1-inv2",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "상태" }),
      "normal",
    );
    await user.type(
      screen.getByRole("searchbox", { name: "포인트명 검색" }),
      "전류",
    );
    expect(nav.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/points?plant=p-haessal1&device=p-haessal1-inv2&status=normal&q=%EC%A0%84%EB%A5%98",
      {
        scroll: false,
      },
    );
  });

  it("주소 조건으로 걸러 보고, OLD는 -- 와 마지막 수신 시각", async () => {
    loginAs("admin");
    nav.search = "plant=p-deulnyeok&status=old";
    renderWithProviders(<PointsPage />);
    const table = await screen.findByRole("table", { name: "설비별 포인트" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(11);
    const cells = within(rows[0])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells[0]).toBe("INV-03");
    expect(cells[2]).toBe("--");
    expect(cells[4]).toMatch(/^10:5\d:\d\d$/);
    expect(cells[5]).toBe("OLD");
    expect(screen.getByRole("combobox", { name: "상태" })).toHaveValue("old");
  });

  it("맞는 포인트가 없으면 안내", async () => {
    loginAs("admin");
    nav.search = "plant=p-haessal1&q=없는포인트";
    renderWithProviders(<PointsPage />);
    expect(
      await screen.findByText("조건에 맞는 포인트가 없습니다."),
    ).toBeInTheDocument();
    expect(screen.getByText("0개 포인트")).toBeInTheDocument();
  });
});
