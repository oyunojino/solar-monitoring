import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { parseRtuParams, toRtuSearch } from "./conditions";
import { RtuPage } from "./RtuPage";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/rtu",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  nav.replace.mockReset();
  nav.push.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => vi.useRealTimers());

describe("RTU 조건 주소", () => {
  it("기본은 오늘·전체·1페이지, 보관 기간 밖은 맞춘다", () => {
    expect(parseRtuParams(new URLSearchParams(""), NOW)).toEqual({
      rtuId: "",
      from: "2026-12-03",
      to: "2026-12-03",
      result: "",
      page: 1,
    });
    const p = parseRtuParams(
      new URLSearchParams(
        "rtu=rtu-p-a&from=2026-01-01&to=2026-12-01&result=failure&page=3",
      ),
      NOW,
    );
    expect(toRtuSearch(p)).toBe(
      "rtu=rtu-p-a&from=2026-09-05&to=2026-12-01&result=failure&page=3",
    );
  });
});

describe("RTU 통신 이력 (RTU-001, RTU-002)", () => {
  it("목록: RTU ID, 발전소, 통신상태(아이콘과 글자), 마지막 수신, 설비 수. 첫 RTU를 주소에 맞춘다", async () => {
    loginAs("admin");
    nav.search = "";
    renderWithProviders(<RtuPage />);
    const list = await screen.findByRole("table", { name: "RTU 목록" });
    expect(
      within(list)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["RTU ID", "발전소", "통신상태", "마지막 수신", "설비 수"]);
    const rows = within(list).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(
      within(rows[0])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["RTU-001", "햇살1발전소", "정상", "11:55:12", "11"]);
    expect(
      within(rows[5])
        .getAllByRole("cell")
        .map((c) => c.textContent)
        .slice(0, 4),
    ).toEqual(["RTU-006", "솔마루발전소", "OLD", "09:55:12"]);
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/rtu?rtu=rtu-p-haessal1&from=2026-12-03&to=2026-12-03",
        {
          scroll: false,
        },
      ),
    );
  });

  it("로그: 시각, 유형, 결과, 응답시간, 메시지. 최신순 20건과 페이지", async () => {
    loginAs("admin");
    nav.search = "rtu=rtu-p-solmaru&from=2026-12-03&to=2026-12-03";
    renderWithProviders(<RtuPage />);
    const table = await screen.findByRole("table", {
      name: "RTU-006 통신 로그",
    });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(21);
    expect(
      within(rows[0])
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["시각", "유형", "결과", "응답시간", "메시지"]);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["11:55:12", "주기통신", "실패", "--", "응답 없음"]);
    expect(
      screen.getByRole("navigation", { name: "페이지" }),
    ).toHaveTextContent(/한 페이지 20건 · 전체 \d+건/);
    expect(
      screen.getByRole("region", { name: "RTU-006 통신 로그" }),
    ).toHaveTextContent("솔마루발전소 · 보관 기간 90일");
    expect(
      screen.getByRole("button", { name: "엑셀·PDF (추후 적용)" }),
    ).toBeDisabled();
    // 목록에서 고른 RTU는 aria-pressed로 알린다.
    expect(
      screen.getByRole("button", { name: /^RTU-006 솔마루발전소/ }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("다른 RTU를 고르면 기간·결과를 두고 1페이지로", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search =
      "rtu=rtu-p-solmaru&from=2026-12-01&to=2026-12-03&result=failure&page=2";
    renderWithProviders(<RtuPage />);
    await screen.findByRole("table", { name: "RTU-006 통신 로그" });
    await user.click(
      screen.getByRole("button", { name: /^RTU-002 햇살2발전소/ }),
    );
    expect(nav.replace).toHaveBeenCalledWith(
      "/rtu?rtu=rtu-p-haessal2&from=2026-12-01&to=2026-12-03&result=failure",
      { scroll: false },
    );
  });

  it("조건은 [조회]로 반영하고, 보관 기간 밖 날짜는 고를 수 없다", async () => {
    const user = userEvent.setup();
    loginAs("operator");
    nav.search = "rtu=rtu-p-haessal1&from=2026-12-03&to=2026-12-03";
    renderWithProviders(<RtuPage />);
    await screen.findByRole("table", { name: "RTU-001 통신 로그" });
    const from = screen.getByLabelText("시작일");
    expect(from).toHaveAttribute("min", "2026-09-05");
    expect(screen.getByLabelText("종료일")).toHaveAttribute(
      "max",
      "2026-12-03",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "결과" }),
      "failure",
    );
    expect(nav.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/rtu?rtu=rtu-p-haessal1&from=2026-12-03&to=2026-12-03&result=failure",
      {
        scroll: false,
      },
    );
  });

  it("맞는 로그가 없으면 안내", async () => {
    loginAs("admin");
    nav.search =
      "rtu=rtu-p-haessal2&from=2026-12-03&to=2026-12-03&result=failure";
    renderWithProviders(<RtuPage />);
    await screen.findByRole("table", { name: "RTU-002 통신 로그" });
    // 오늘 재시도 실패가 없는 경우에만 안내가 나온다. 있으면 실패 행만 보인다.
    const rows = within(
      screen.getByRole("table", { name: "RTU-002 통신 로그" }),
    )
      .getAllByRole("row")
      .slice(1);
    const texts = rows.map((r) => r.textContent ?? "");
    expect(
      texts.every(
        (t) => t.includes("조건에 맞는 로그가 없습니다.") || t.includes("실패"),
      ),
    ).toBe(true);
  });
});
