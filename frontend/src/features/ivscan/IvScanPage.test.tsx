import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestControl } from "@/api/controls";
import { useBusinessSelection } from "@/features/business";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { ivScanSettings } from "@/mocks/data/ivscans";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { IvScanPage } from "./IvScanPage";

vi.mock("@/components/charts/TrendLineChart", () => ({ default: () => null }));
vi.mock("@/components/charts/IvCurveChart", () => ({ default: () => null }));

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/iv-scan",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  controlOutcomeSettings.force = "success";
  controlOutcomeSettings.delayMs = [3000, 3000];
  ivScanSettings.force = "completed";
  ivScanSettings.runMs = [5000, 5000];
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => {
  vi.useRealTimers();
  controlOutcomeSettings.force = null;
  controlOutcomeSettings.delayMs = [2000, 4000];
  ivScanSettings.force = null;
  ivScanSettings.runMs = [18_000, 22_000];
});

async function renderPanel(plant: string, inv: number) {
  loginAs("operator");
  nav.search = `plant=${plant}&inverter=${plant}-inv${inv}`;
  renderWithProviders(<IvScanPage />);
  return screen.findByRole("region", { name: "기동·정지 / IV 스캔" });
}

const tick = (sec: number) =>
  act(() => vi.setSystemTime(new Date(NOW.getTime() + sec * 1000)));

describe("기동·정지 (IVS-005)", () => {
  it("운전 중이면 정지만, 확인 뒤 요청 → 전송 중 → 성공", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 2);
    expect(
      within(panel).getByRole("button", { name: "기동 요청" }),
    ).toBeDisabled();
    expect(panel).toHaveTextContent("기동: 운전 중인 인버터입니다.");
    await user.click(within(panel).getByRole("button", { name: "정지 요청" }));
    const dialog = within(panel).getByRole("alertdialog", {
      name: "실행 확인",
    });
    expect(dialog).toHaveTextContent("INV-02 정지를 실행할까요?");
    expect(within(dialog).getByRole("button", { name: "취소" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "실행" }));

    const progress = await within(panel).findByRole("status", {
      name: "진행 상태",
    });
    expect(progress).toHaveTextContent(/^정지요청→전송 대기/);
    expect(panel).toHaveTextContent("처리 중인 요청이 있습니다.");
    for (const name of ["기동 요청", "정지 요청", "IV 스캔 실행"]) {
      expect(within(panel).getByRole("button", { name })).toBeDisabled();
    }
    tick(3);
    await waitFor(
      () => expect(progress).toHaveTextContent("정지요청→전송 중→성공"),
      { timeout: 3000 },
    );
    // 정지 상태가 반영되면 기동만 쓸 수 있다.
    tick(10 * 60);
    await waitFor(
      () =>
        expect(
          within(panel).getByRole("button", { name: "기동 요청" }),
        ).toBeEnabled(),
      {
        timeout: 3000,
      },
    );
    expect(
      within(panel).getByRole("button", { name: "정지 요청" }),
    ).toBeDisabled();
    expect(
      within(panel).getByRole("button", { name: "IV 스캔 실행" }),
    ).toBeDisabled();
    expect(panel).toHaveTextContent(
      "IV 스캔: 정지한 인버터는 스캔할 수 없습니다.",
    );
  }, 15_000);

  it("취소하면 요청하지 않고 누른 버튼으로 초점을 돌린다", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 1);
    await user.click(within(panel).getByRole("button", { name: "정지 요청" }));
    await user.click(within(panel).getByRole("button", { name: "취소" }));
    expect(within(panel).queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("status")).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "정지 요청" }),
    ).toHaveFocus();
  });
});

describe("IV 스캔 (IVS-006)", () => {
  it("조건을 충족하면 실행: 대기 → 진행 → 완료", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 3);
    const conditions = within(panel).getByRole("list", { name: "스캔 조건" });
    expect(conditions).toHaveTextContent(
      /통신 정상 \(충족\)운전 중 \(충족\)일사량 \d+ W\/m² \(300 이상 충족\)/,
    );
    await user.click(
      within(panel).getByRole("button", { name: "IV 스캔 실행" }),
    );
    expect(within(panel).getByRole("alertdialog")).toHaveTextContent(
      "INV-03 IV 스캔을 실행할까요?",
    );
    await user.click(within(panel).getByRole("button", { name: "실행" }));
    const progress = await within(panel).findByRole("status", {
      name: "진행 상태",
    });
    expect(progress).toHaveTextContent(/^IV 스캔대기→ 완료/);
    tick(3);
    await waitFor(
      () => expect(progress).toHaveTextContent(/^IV 스캔대기→진행→ 완료/),
      { timeout: 3000 },
    );
    tick(8);
    await waitFor(
      () => expect(progress).toHaveTextContent("IV 스캔대기→진행→완료"),
      { timeout: 3000 },
    );
  }, 15_000);

  it("밤에는 운전·일사량 조건 불충족으로 막는다", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 22, 0, 0));
    const panel = await renderPanel("p-haessal1", 1);
    const conditions = within(panel).getByRole("list", { name: "스캔 조건" });
    expect(conditions).toHaveTextContent("운전 정지 (불충족)");
    expect(conditions).toHaveTextContent("일사량 0 W/m² (300 이상 불충족)");
    expect(
      within(panel).getByRole("button", { name: "IV 스캔 실행" }),
    ).toBeDisabled();
    expect(panel).toHaveTextContent("IV 스캔: 스캔 조건을 충족하지 않습니다");
  });

  it("OLD 인버터는 모두 막는다", async () => {
    const panel = await renderPanel("p-deulnyeok", 3);
    expect(panel).toHaveTextContent(
      "OLD통신 비정상(OLD) 상태에서는 요청할 수 없습니다.",
    );
    for (const name of ["기동 요청", "정지 요청", "IV 스캔 실행"]) {
      expect(within(panel).getByRole("button", { name })).toBeDisabled();
    }
    expect(
      within(panel).getByRole("list", { name: "스캔 조건" }),
    ).toHaveTextContent(
      "통신 비정상 (불충족)운전 -- (확인 불가)일사량 -- (확인 불가)",
    );
  });

  it("다시 들어와도 처리 중인 기동·정지를 이어서 보여 준다", async () => {
    loginAs("operator");
    controlOutcomeSettings.force = "timeout";
    await requestControl({
      inverterId: "p-haessal1-inv6",
      item: "inverter_stop",
      setting: null,
    });
    vi.setSystemTime(new Date(NOW.getTime() + 5000));
    const panel = await renderPanel("p-haessal1", 6);
    const progress = await within(panel).findByRole("status", {
      name: "진행 상태",
    });
    expect(progress).toHaveTextContent(/^정지요청→전송 중/);
  });
});

describe("IV SCAN POINTS·스트링 정보 (IVS-007, 008)", () => {
  it("마지막 스캔, 스트링 1~3 곡선(범례·요약), 최대 4개, 표로 보기", async () => {
    const user = userEvent.setup();
    await renderPanel("p-haessal1", 2);
    const tabs = await screen.findByRole("region", {
      name: "IV 스캔과 제어 이력",
    });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["IV SCAN POINTS", "스트링 정보", "제어 이력 (최근 10건)"]);
    expect(await within(tabs).findByText(/마지막 스캔/)).toHaveTextContent(
      /^마지막 스캔 12\.02 12:00 · 일사량 \d+ W\/m²$/,
    );
    const legend = within(tabs).getByRole("list", { name: "범례" });
    expect(legend).toHaveTextContent(
      "스트링 1 (실선)스트링 2 (긴 점선)스트링 3 (짧은 점선)",
    );
    expect(within(tabs).getByRole("img")).toHaveAccessibleName(
      /^전압-전류 곡선, 스트링 1\(S-013\) 단락전류 \d+\.\d\d A, 개방전압 8\d\d V; 스트링 2\(S-014\)/,
    );

    const group = within(tabs).getByRole("group", { name: /겹쳐 볼 스트링/ });
    await user.click(within(group).getByRole("checkbox", { name: "스트링 2" }));
    await user.click(within(group).getByRole("checkbox", { name: "스트링 5" }));
    await user.click(within(group).getByRole("checkbox", { name: "스트링 6" }));
    expect(legend).toHaveTextContent(
      "스트링 1 (실선)스트링 3 (짧은 점선)스트링 5 (긴 점선)스트링 6 (1점 쇄선)",
    );
    expect(
      within(group).getByRole("checkbox", { name: "스트링 7" }),
    ).toBeDisabled();
    expect(group).toHaveAccessibleName("겹쳐 볼 스트링 (최대 4개, 4개 선택)");

    const table = within(tabs).getByRole("table", { name: "IV SCAN POINTS" });
    expect(within(table).getAllByRole("row")).toHaveLength(22);
    expect(within(table).getAllByRole("columnheader")).toHaveLength(9);
    expect(
      within(within(table).getAllByRole("row")[1]).getAllByRole("cell")[2]
        .textContent,
    ).toMatch(/^\d+\.\d\d$/);

    await user.click(within(tabs).getByRole("tab", { name: "스트링 정보" }));
    const strings = await within(tabs).findByRole("table", {
      name: "스트링 정보",
    });
    const rows = within(strings).getAllByRole("row");
    expect(rows).toHaveLength(13);
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["S-013", "스트링 1", "21"]);
  });

  it("OLD 인버터는 스캔 데이터 없음", async () => {
    await renderPanel("p-deulnyeok", 3);
    const tabs = await screen.findByRole("region", {
      name: "IV 스캔과 제어 이력",
    });
    expect(tabs).toHaveTextContent("-- 스캔 데이터가 없습니다.");
  });
});
