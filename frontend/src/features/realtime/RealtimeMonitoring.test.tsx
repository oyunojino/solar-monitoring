import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPlantRealtime } from "@/api/plants";
import { useBusinessSelection } from "@/features/business";
import { formatKw, formatKwh, formatPercent } from "@/lib/format";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { RealtimeMonitoring } from "./RealtimeMonitoring";

// 차트 그림은 브라우저에서 확인한다. 테스트는 요약과 표로 본다.
vi.mock("@/components/charts/EnergyBarChart", () => ({ default: () => null }));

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
    expect(screen.getByText(/^마지막 업데이트/)).toHaveTextContent(
      "마지막 업데이트 11:55:12",
    );
  });
});

async function renderPlant(
  plantId: string,
  role: "admin" | "customer" = "admin",
) {
  loginAs(role);
  nav.search = `plant=${plantId}`;
  renderWithProviders(<RealtimeMonitoring />);
  const status = await screen.findByRole("region", { name: "발전소 상태" });
  await within(status).findByText("계통");
  const metrics = await screen.findByRole("region", { name: "발전 지표" });
  const statusOf = (name: string) =>
    within(status).getByText(name).nextElementSibling!.textContent;
  const metric = (label: string) =>
    within(metrics).getByText(label).parentElement!.textContent;
  return { statusOf, metric };
}

describe("계통·통신·운영 상태 (MON-006, 007, 008)", () => {
  it("정상 발전소", async () => {
    const { statusOf } = await renderPlant("p-haessal1");
    expect(statusOf("계통")).toMatch(/^정상선간전압 3\d\d V$/);
    expect(statusOf("통신")).toBe("정상15분 내 주기통신 정상");
    expect(statusOf("운영")).toBe("운영중DC 전류 0.5 A 초과");
  });

  it("정전 발전소는 계통 정전, 운영 정지", async () => {
    const { statusOf, metric } = await renderPlant("p-baramgol");
    expect(statusOf("계통")).toBe("정전선간전압 0 V");
    expect(statusOf("운영")).toBe("정지DC 전류 0.5 A 이하");
    expect(metric("현재 출력")).toBe("현재 출력0.0kW통신 정상 인버터 6대 합산");
  });

  it("통신 비정상 발전소는 OLD, 전압·전류·일사량은 --", async () => {
    const { statusOf, metric } = await renderPlant("p-solmaru");
    expect(statusOf("계통")).toBe("OLD통신 비정상");
    expect(statusOf("통신")).toBe("비정상15분 내 주기통신 2개 미만");
    expect(statusOf("운영")).toBe("OLD통신 비정상");
    expect(metric("전압")).toBe("전압--V10 V 이상 평균");
    expect(metric("전류")).toBe("전류--A인버터 합산");
    expect(metric("일사량")).toBe("일사량--W/m²경사면");
  });

  it("상전압 발전소는 상전압으로 표시한다", async () => {
    const { statusOf } = await renderPlant("p-narae1", "customer");
    expect(statusOf("계통")).toMatch(/^정상상전압 2\d\d V$/);
  });
});

describe("발전 지표 (MON-009 ~ 014)", () => {
  it("정의서 형식으로 보여 준다", async () => {
    const rt = await (async () => {
      loginAs("admin");
      return getPlantRealtime("p-haessal1");
    })();
    const { metric } = await renderPlant("p-haessal1");

    expect(metric("현재 출력")).toBe(
      `현재 출력${formatKw(rt.currentOutputKw)}kW통신 정상 인버터 10대 합산`,
    );
    expect(metric("발전량")).toBe(
      `발전량${formatKwh(rt.todayEnergyKwh)}kWh금일 누적`,
    );
    expect(metric("최대출력")).toMatch(
      new RegExp(`^최대출력${formatKw(rt.maxOutput.kw)}kW\\d+시 \\d+분 발생$`),
    );
    expect(metric("이용률")).toBe(
      `이용률${formatPercent(rt.utilizationPercent)}%24시간 기준`,
    );
    expect(metric("발전시간")).toMatch(
      /^발전시간\d+시간 \d+분발전량 ÷ 설비용량$/,
    );
    expect(metric("전압")).toMatch(/^전압3\d\dV10 V 이상 평균$/);
    expect(metric("전류")).toMatch(/^전류[\d,]+A인버터 합산$/);
    expect(metric("일사량")).toMatch(/^일사량[\d,]+W\/m²경사면$/);
  });
});

describe("시간대별 발전량 (MON-015)", () => {
  it("요약을 이미지 이름으로 읽고, 표로도 볼 수 있다", async () => {
    await renderPlant("p-haessal1");
    const panel = screen.getByRole("region", { name: "시간대별 발전량" });
    const chart = within(panel).getByRole("img");
    expect(chart).toHaveAccessibleName(
      /^시간대별 발전량\(kWh\): 06시 [\d,]+\.\d, .*, 12시 [\d,]+\.\d\(진행 중\)$/,
    );

    const table = within(panel).getByRole("table", { name: "시간대별 발전량" });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent(/^06시[\d,]+\.\d$/);
    expect(rows.at(-1)).toHaveTextContent(/^12시[\d,]+\.\d \(진행 중\)$/);
  });
});

describe("인버터 현황 (MON-001, 002, 016, 017)", () => {
  const rowOf = (name: string) =>
    screen.getByRole("cell", { name }).closest("tr")!;

  it("상태 요약과 정상 인버터의 계측값", async () => {
    await renderPlant("p-haessal1");
    const panel = screen.getByRole("region", {
      name: "인버터 상태 · 최대출력 · 누적발전량",
    });
    expect(panel).toHaveTextContent(
      "정상 9 · 발전 저하 1 · 누적발전량은 설치 이후 기준",
    );

    const table = within(panel).getByRole("table", { name: "인버터 현황" });
    expect(within(table).getAllByRole("row")).toHaveLength(11);
    const cells = within(rowOf("INV-01"))
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells[1]).toBe("정상");
    expect(cells[2]).toMatch(/^[\d,]+\.\d$/);
    expect(cells[3]).toMatch(/^3\d\d$/);
    expect(cells[4]).toMatch(/^[\d,]+$/);
    expect(cells[5]).toMatch(/^\d+\.\d$/);
    expect(cells[6]).toMatch(/^[\d,]+\.\d$/);
    expect(cells[7]).toMatch(/^\d\d:\d\d$/);
    expect(cells[8]).toMatch(/^[\d,]+\.\d$/);
    expect(cells[9]).toBe("11:55:12");
    expect(within(rowOf("INV-04")).getAllByRole("cell")[1]).toHaveTextContent(
      "발전 저하",
    );
  });

  it("통신 두절 인버터는 OLD, 계측값은 --, 마지막 수신 시각", async () => {
    await renderPlant("p-deulnyeok");
    const cells = within(rowOf("INV-03"))
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells.slice(1, 9)).toEqual([
      "OLD",
      "--",
      "--",
      "--",
      "--",
      "--",
      "--",
      "--",
    ]);
    expect(cells[9]).toMatch(/^마지막 수신 10:5\d:12$/);
    expect(screen.getByText(/^정상 9 · OLD 1 · 누적/)).toBeInTheDocument();
  });
});

describe("갱신", () => {
  it("1분마다 자동 갱신하고, 지금 갱신으로 다시 받는다", async () => {
    await renderPlant("p-haessal1");
    expect(
      screen.getByText(/마지막 갱신 12:00:\d\d · 1분마다 자동 갱신/),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "지금 갱신" }));
    expect(
      await screen.findByRole("button", { name: "지금 갱신" }),
    ).toBeEnabled();
  });
});
