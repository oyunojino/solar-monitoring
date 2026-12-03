import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { PlantMonitoring } from "./PlantMonitoring";

vi.mock("@/components/charts/EnergyBarChart", () => ({ default: () => null }));

const excel = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock("./excel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./excel")>()),
  downloadExcel: excel.download,
}));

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

describe("조회 요약 (PMON-002 ~ 008, 012)", () => {
  const cells = async () => {
    const region = await screen.findByRole("region", { name: "조회 요약" });
    return [...region.querySelectorAll(":scope > div > div")].map(
      (c) => c.textContent,
    );
  };

  it("일간 5칸", async () => {
    renderPage("plant=p-haessal1&unit=day&date=2026-12-02");
    const texts = await cells();
    expect(texts).toHaveLength(5);
    expect(texts[0]).toMatch(/^총 발전량[\d,]+\.\dkWh2026\.12\.02$/);
    expect(texts[1]).toMatch(
      /^전일 대비[+-]?\d+\.\d%(▲ 증가|▼ 감소|변동 없음) · 전일 [\d,]+\.\d kWh$/,
    );
    expect(texts[2]).toMatch(/^최고 발전량 \(시간대\)[\d,]+\.\dkWh\d+시$/);
    expect(texts[3]).toMatch(/^최대 출력[\d,]+\.\dkW2026\.12\.02 \d\d:\d\d$/);
    expect(texts[4]).toMatch(
      /^누적발전량[\d,]+\.\dkWh설치 이후 ~ 2026\.12\.02$/,
    );
  });

  it("월간 6칸, 진행 중이면 전일까지 평균", async () => {
    renderPage("plant=p-haessal1&unit=month&date=2026-12");
    const texts = await cells();
    expect(texts.map((t) => t!.split(/[\d+-]/)[0])).toEqual([
      "총 발전량",
      "전년 동월 대비",
      "일 평균 발전량",
      "최대 발전량 (일)",
      "최대 출력",
      "누적발전량",
    ]);
    expect(texts[0]).toMatch(/2026년 12월 \(3일 12:00까지\)$/);
    expect(texts[1]).toMatch(/· 전년 동월 같은 기간 [\d,]+\.\d kWh$/);
    expect(texts[2]).toMatch(/kWh2일 \(전일까지\)$/);
    expect(texts[3]).toMatch(/kWh12월 [1-3]일$/);
  });

  it("설치한 해는 전년 비교를 하지 않는다", async () => {
    renderPage("plant=p-saebyeok&unit=year&date=2025");
    const texts = await cells();
    expect(texts[1]).toBe("전년 대비--%비교 데이터 없음");
    expect(texts[2]).toMatch(/kWh184일 기준$/);
  });
});

describe("기간 발전량 차트 (PMON-009)", () => {
  it("월간은 일별 발전량, 요약과 표로도 본다", async () => {
    renderPage("plant=p-haessal1&unit=month&date=2026-11");
    const panel = await screen.findByRole("region", { name: "일별 발전량" });
    expect(panel).toHaveTextContent("2026년 11월 · 단위 kWh");
    expect(within(panel).getByRole("img")).toHaveAccessibleName(
      /^일별 발전량\(kWh\): 1 [\d,]+\.\d, 2 /,
    );
    const rows = within(
      within(panel).getByRole("table", { name: "일별 발전량" }),
    ).getAllByRole("row");
    expect(rows).toHaveLength(31);
  });

  it("진행 중인 년간은 점선 막대 안내", async () => {
    renderPage("plant=p-haessal1&unit=year&date=2026");
    const panel = await screen.findByRole("region", { name: "월별 발전량" });
    expect(panel).toHaveTextContent("점선 막대는 진행 중인 기간");
    expect(within(panel).getByRole("img")).toHaveAccessibleName(
      /12월 [\d,]+\.\d\(진행 중\)$/,
    );
  });
});

describe("인버터별 발전량·최대출력·가동률 (PMON-010, 011, 013)", () => {
  it("선택 기간 값, 가동률은 소수 첫째 자리", async () => {
    renderPage("plant=p-haessal1&unit=month&date=2026-11");
    const table = await screen.findByRole("table", { name: "인버터별 발전량" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(11);
    const cells = within(rows[1])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells[0]).toBe("INV-01");
    expect(cells[1]).toMatch(/^[\d,]+\.\d$/);
    expect(cells[2]).toMatch(/^[\d,]+\.\d$/);
    expect(cells[3]).toMatch(/^(9\d|100)\.\d$/);
    const inv4 = within(rows[4])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(Number(inv4[3])).toBeLessThan(Number(cells[3]));
  });
});

describe("엑셀 다운로드 (PMON-014)", () => {
  it("화면에 보이는 조회 결과를 내려받는다", async () => {
    const user = userEvent.setup();
    excel.download.mockResolvedValue(undefined);
    renderPage("plant=p-haessal1&unit=year&date=2025");
    await screen.findByRole("region", { name: "월별 발전량" });
    await user.click(screen.getByRole("button", { name: "엑셀 다운로드" }));
    expect(excel.download).toHaveBeenCalledWith(
      expect.objectContaining({ unit: "year", key: "2025" }),
    );
  });

  it("실패하면 알린다", async () => {
    const user = userEvent.setup();
    excel.download.mockRejectedValue(new Error("x"));
    renderPage("plant=p-haessal1&unit=day&date=2026-12-02");
    await screen.findByRole("region", { name: "시간대별 발전량" });
    await user.click(screen.getByRole("button", { name: "엑셀 다운로드" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "엑셀 파일을 만들지 못했습니다.",
    );
    expect(screen.getByRole("button", { name: "엑셀 다운로드" })).toBeEnabled();
  });
});
