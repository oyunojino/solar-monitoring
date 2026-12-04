import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestControl } from "@/api/controls";
import type { ControlRecord } from "@/api/types";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { AlarmHistory } from "./AlarmHistory";
import { ControlTable } from "./ControlTable";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/history",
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

const record = (over: Partial<ControlRecord>): ControlRecord => ({
  id: "c1",
  requestedAt: new Date(2026, 11, 3, 9, 12, 8).toISOString(),
  requester: { id: "u-operator", name: "이운영" },
  plantId: "p-haessal1",
  plantName: "햇살1발전소",
  inverterId: "p-haessal1-inv1",
  inverterName: "INV-01",
  item: "active_power",
  setting: { kind: "percent", value: 80 },
  result: "success",
  ...over,
});

describe("제어 이력 표 (HIS-001)", () => {
  it("요청 시각, 요청자, 대상, 항목, 설정값, 결과(아이콘과 글자)", () => {
    render(
      <ControlTable
        now={NOW}
        records={[
          record({}),
          record({
            id: "c2",
            item: "power_factor",
            setting: { kind: "power_factor", mode: "lagging", value: 0.95 },
            result: "timeout",
          }),
          record({
            id: "c3",
            item: "iv_scan",
            setting: null,
            result: "failure",
          }),
        ]}
      />,
    );
    const rows = screen.getAllByRole("row");
    expect(
      within(rows[0])
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["요청 시각", "요청자", "대상", "항목", "설정값", "결과"]);
    const cells = (i: number) =>
      within(rows[i])
        .getAllByRole("cell")
        .map((c) => c.textContent);
    expect(cells(1)).toEqual([
      "12.03 09:12:08",
      "이운영",
      "햇살1발전소 INV-01",
      "유효전력",
      "80 %",
      "성공",
    ]);
    expect(cells(2).slice(3)).toEqual(["역률", "지상 0.95", "시간초과"]);
    expect(cells(3).slice(3)).toEqual(["IV 스캔", "-", "실패"]);
    expect(
      within(rows[3]).getAllByRole("cell")[5].querySelector("svg"),
    ).not.toBeNull();
  });

  it("한 인버터의 이력이면 대상 칸을 뺀다", () => {
    render(<ControlTable now={NOW} records={[record({})]} hideTarget />);
    expect(
      screen.queryByRole("columnheader", { name: "대상" }),
    ).not.toBeInTheDocument();
  });
});

describe("제어 이력 탭", () => {
  it("요청자·결과 조건으로 조회하고 최신순 20건씩", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search = "tab=control&from=2026-01-01&to=2026-12-03";
    renderWithProviders(<AlarmHistory />);
    const table = await screen.findByRole("table", { name: "제어 이력" });
    expect(within(table).getAllByRole("row")).toHaveLength(21);
    expect(screen.getByRole("tab", { name: "제어 이력" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.queryByRole("region", { name: "알람 확인·조치" }),
    ).not.toBeInTheDocument();

    const requester = screen.getByRole("combobox", { name: "요청자" });
    await screen.findByRole("option", { name: "최운영" });
    await user.selectOptions(requester, "u-admin");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "결과" }),
      "failure",
    );
    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/history?tab=control&from=2026-01-01&to=2026-12-03&requester=u-admin&result=failure",
      { scroll: false },
    );
  });

  it("탭을 바꾸면 기간과 발전소만 남기고 알람 이력으로", async () => {
    const user = userEvent.setup();
    loginAs("operator");
    nav.search =
      "tab=control&from=2026-10-01&to=2026-12-03&plant=p-haessal1&result=success";
    renderWithProviders(<AlarmHistory />);
    await screen.findByRole("table", { name: "제어 이력" });
    await user.click(screen.getByRole("tab", { name: "알람 이력" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/history?tab=alarm&from=2026-10-01&to=2026-12-03&plant=p-haessal1",
      {
        scroll: false,
      },
    );
  });

  it("제어 화면에서 들어오면 인버터 조건을 칩으로 보여 주고 해제할 수 있다", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    // 생성된 이력에 없을 수 있어 요청 하나를 남긴다.
    controlOutcomeSettings.force = "success";
    controlOutcomeSettings.delayMs = [0, 0];
    await requestControl({
      inverterId: "p-haessal1-inv2",
      item: "active_power",
      setting: { kind: "mppt" },
    });
    controlOutcomeSettings.force = null;
    controlOutcomeSettings.delayMs = [2000, 4000];
    nav.search =
      "tab=control&from=2026-01-01&to=2026-12-03&plant=p-haessal1&inverter=p-haessal1-inv2";
    renderWithProviders(<AlarmHistory />);
    const table = await screen.findByRole("table", { name: "제어 이력" });
    const targets = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[2].textContent);
    expect(new Set(targets)).toEqual(new Set(["햇살1발전소 INV-02"]));
    expect(screen.getByText(/INV-02만 보기/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "INV-02 조건 해제" }));
    expect(nav.push).toHaveBeenCalledWith(
      "/history?tab=control&from=2026-01-01&to=2026-12-03&plant=p-haessal1",
      {
        scroll: false,
      },
    );
  });
});
