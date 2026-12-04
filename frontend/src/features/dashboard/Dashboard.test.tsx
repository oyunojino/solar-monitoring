import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardPlants } from "@/api/dashboard";
import { server } from "@/mocks/node";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { formatKw, formatKwh, formatPercent } from "@/lib/format";
import { Dashboard } from "./Dashboard";
import { summarizePlants } from "./rules";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("전체 현황 요약 (DASH-001)", () => {
  it("합계를 정의서 형식으로 보여 주고 OLD 제외를 알린다", async () => {
    loginAs("admin");
    const expected = summarizePlants(
      (await getDashboardPlants("biz-gaon")).plants,
    );
    renderWithProviders(<Dashboard />);

    const band = await screen.findByRole("region", { name: "전체 현황" });
    await within(band).findByText("발전소 7개소");
    expect(
      within(band).getByText(formatKw(expected.totalCapacityKw)),
    ).toBeInTheDocument();
    expect(
      within(band).getByText(formatKw(expected.currentOutputKw)),
    ).toBeInTheDocument();
    expect(
      within(band).getByText(formatKwh(expected.todayEnergyKwh)),
    ).toBeInTheDocument();
    expect(
      within(band).getByText(
        `설비용량 대비 ${formatPercent(expected.outputRatioPercent)}% · OLD 1개소 제외`,
      ),
    ).toBeInTheDocument();
    expect(
      within(band).getByText("00:00~12:00 · OLD 1개소 제외"),
    ).toBeInTheDocument();
  });

  it("OLD 발전소가 없으면 제외 문구가 없다", async () => {
    loginAs("customer");
    renderWithProviders(<Dashboard />);

    const band = await screen.findByRole("region", { name: "전체 현황" });
    await within(band).findByText("발전소 2개소");
    expect(within(band).queryByText(/OLD/)).not.toBeInTheDocument();
  });
});

describe("알람 요약 (DASH-002)", () => {
  it("미확인 알람 건수를 등급별로, 최근 알람을 최신순으로 보여 준다", async () => {
    loginAs("admin");
    renderWithProviders(<Dashboard />);

    const band = await screen.findByRole("region", { name: "전체 현황" });
    expect(
      await within(band).findByText("미확인 알람 3건"),
    ).toBeInTheDocument();

    const list = await screen.findByRole("list", { name: "미확인 알람 목록" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "긴급11:30:00바람골발전소계통 이상(정전 감지)",
      "정보11:10:00햇살1발전소INV-04 발전 저하",
      "경고10:55:00들녘발전소INV-03 통신 두절",
    ]);
    expect(screen.getByRole("link", { name: "전체 보기" })).toHaveAttribute(
      "href",
      "/history?ack=unacked",
    );
  });
});

describe("발전소 지도 (DASH-003)", () => {
  it("발전소마다 상태를 글자로 알리고 실시간 모니터링으로 연결한다", async () => {
    loginAs("admin");
    renderWithProviders(<Dashboard />);

    const map = await screen.findByRole("region", { name: "발전소 지도" });
    const outage = await within(map).findByRole("link", {
      name: "바람골발전소 긴급",
    });
    expect(outage).toHaveAttribute("href", "/realtime?plant=p-baramgol");
    expect(
      within(map).getByRole("link", { name: "솔마루발전소 OLD" }),
    ).toBeInTheDocument();
    expect(
      within(map).getByRole("link", { name: "들녘발전소 경고" }),
    ).toBeInTheDocument();
    // 정보 등급(발전 저하)만 있으면 정상
    expect(
      within(map).getByRole("link", { name: "햇살1발전소 정상" }),
    ).toBeInTheDocument();
    expect(within(map).getAllByRole("link")).toHaveLength(7);
  });
});

describe("발전소 현황 표 (DASH-004)", () => {
  it("이상 발전소를 먼저 보여 주고 OLD 행은 값 대신 --", async () => {
    loginAs("admin");
    const { plants } = await getDashboardPlants("biz-gaon");
    renderWithProviders(<Dashboard />);

    const table = await screen.findByRole("table", { name: "발전소 현황" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((r) => within(r).getAllByRole("cell")[1].textContent),
    ).toEqual([
      "바람골발전소",
      "들녘발전소",
      "솔마루발전소",
      "노을발전소",
      "새벽발전소",
      "햇살1발전소",
      "햇살2발전소",
    ]);

    const old = within(rows[2])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(old).toEqual([
      "OLD",
      "솔마루발전소",
      "강원 삼척시",
      "299.0",
      "--",
      "--",
      "--",
    ]);

    const haessal = plants.find((p) => p.name === "햇살1발전소")!;
    const row = within(rows[5])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(row).toEqual([
      "정상",
      "햇살1발전소",
      "전남 해남군",
      "998.0",
      formatKw(haessal.currentOutputKw),
      formatKwh(haessal.todayEnergyKwh),
      formatPercent((haessal.todayEnergyKwh! / (998 * 24)) * 100),
    ]);
    expect(
      within(rows[0]).getByRole("link", { name: "바람골발전소" }),
    ).toHaveAttribute("href", "/realtime?plant=p-baramgol");
  });
});

describe("갱신", () => {
  it("마지막 갱신 시각을 보여 주고, 지금 갱신을 누르면 다시 조회한다", async () => {
    loginAs("admin");
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("table", { name: "발전소 현황" });
    expect(screen.getByText(/마지막 갱신 12:00:00/)).toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 30));
    await user.click(screen.getByRole("button", { name: "지금 갱신" }));

    expect(await screen.findByText(/마지막 갱신 12:00:30/)).toBeInTheDocument();
  });

  it("조회에 실패하면 패널마다 다시 시도할 수 있다", async () => {
    loginAs("admin");
    server.use(
      http.get(
        "*/api/dashboard/plants",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    renderWithProviders(<Dashboard />);

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThanOrEqual(3); // 요약, 지도, 표
    expect(
      screen.getAllByRole("button", { name: "다시 시도" }).length,
    ).toBeGreaterThanOrEqual(3);
  });
});
