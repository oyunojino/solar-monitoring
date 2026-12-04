import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestControl } from "@/api/controls";
import { useBusinessSelection } from "@/features/business";
import { controlOutcomeSettings } from "@/mocks/data/controls";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { PlantControl } from "./PlantControl";

vi.mock("@/components/charts/TrendLineChart", () => ({ default: () => null }));

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/control",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const NOW = new Date(2026, 11, 3, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  controlOutcomeSettings.force = "success";
  controlOutcomeSettings.delayMs = [3000, 3000];
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => {
  vi.useRealTimers();
  controlOutcomeSettings.force = null;
  controlOutcomeSettings.delayMs = [2000, 4000];
});

async function renderPanel(plant: string, inv: number) {
  loginAs("operator");
  nav.search = `plant=${plant}&inverter=${plant}-inv${inv}`;
  renderWithProviders(<PlantControl />);
  return screen.findByRole("region", { name: "인버터 제어" });
}

describe("인버터 제어 (CTL-006)", () => {
  it("값을 검사하고, 확인 뒤 요청해 요청 → 전송 중 → 성공으로 바뀐다", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 2);
    const input = within(panel).getByRole("spinbutton", { name: "유효전력" });
    await user.clear(input);
    await user.type(input, "120");
    await user.click(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(panel).toHaveTextContent(
      "유효전력은 정격의 0~100 % 사이 정수로 입력하세요.",
    );
    expect(within(panel).queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "80");
    await user.click(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    );
    const dialog = within(panel).getByRole("alertdialog", {
      name: "제어 확인",
    });
    expect(dialog).toHaveTextContent(
      "INV-02에 유효전력 80 %을(를) 전송합니다.",
    );
    expect(within(dialog).getByRole("button", { name: "취소" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "실행" }));

    const progress = await within(panel).findByRole("status", {
      name: "제어 진행",
    });
    expect(progress).toHaveTextContent(/^요청→전송 대기/);
    expect(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    ).toBeDisabled();
    expect(panel).toHaveTextContent("처리 중인 제어 요청이 있습니다.");

    act(() => vi.setSystemTime(new Date(NOW.getTime() + 1500)));
    await waitFor(() => expect(progress).toHaveTextContent(/^요청→전송 중/), {
      timeout: 3000,
    });
    act(() => vi.setSystemTime(new Date(NOW.getTime() + 3000)));
    await waitFor(
      () => expect(progress).toHaveTextContent("요청→전송 중→성공"),
      { timeout: 3000 },
    );
    await waitFor(() =>
      expect(
        within(panel).getByRole("button", { name: "설정 적용 요청" }),
      ).toBeEnabled(),
    );
  }, 15_000);

  it("확인창에서 취소하면 요청하지 않는다", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 1);
    await user.click(
      within(panel).getByRole("button", { name: "MPPT (자동 최대출력)" }),
    );
    expect(
      within(panel).getByRole("spinbutton", { name: "유효전력" }),
    ).toBeDisabled();
    await user.click(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    );
    expect(within(panel).getByRole("alertdialog")).toHaveTextContent(
      "INV-01에 유효전력 MPPT을(를) 전송합니다.",
    );
    await user.click(within(panel).getByRole("button", { name: "취소" }));
    expect(within(panel).queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole("status", { name: "제어 진행" }),
    ).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    ).toHaveFocus();
  });

  it("무효전력은 현재 유효전력의 역률 0.90 범위, 역률은 지상·진상 0.90~1.00", async () => {
    const user = userEvent.setup();
    const panel = await renderPanel("p-haessal1", 3);
    await user.click(within(panel).getByRole("button", { name: "무효전력" }));
    expect(panel).toHaveTextContent(
      /kvar · -\d+\.\d ~ \d+\.\d \(역률 0\.90 범위\) · \+ 지상 − 진상/,
    );
    const kvar = within(panel).getByRole("spinbutton", { name: "무효전력" });
    await user.clear(kvar);
    await user.type(kvar, "999");
    await user.click(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    );
    expect(panel).toHaveTextContent(
      /무효전력은 -\d+\.\d ~ \d+\.\d kvar\(소수 첫째 자리까지\)로 입력하세요\./,
    );

    await user.click(within(panel).getByRole("button", { name: "역률" }));
    const pf = within(panel).getByRole("spinbutton", { name: "역률" });
    await user.clear(pf);
    await user.type(pf, "0.95");
    await user.selectOptions(
      within(panel).getByRole("combobox", { name: "지상 진상" }),
      "leading",
    );
    await user.click(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    );
    expect(within(panel).getByRole("alertdialog")).toHaveTextContent(
      "INV-03에 역률 진상 0.95을(를) 전송합니다.",
    );
  });

  it("OLD 인버터는 제어를 막는다", async () => {
    const panel = await renderPanel("p-deulnyeok", 3);
    expect(panel).toHaveTextContent(
      "통신 비정상(OLD) 인버터는 제어를 요청할 수 없습니다.",
    );
    expect(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    ).toBeDisabled();
    expect(
      within(panel).getByRole("spinbutton", { name: "유효전력" }),
    ).toBeDisabled();
  });

  it("다시 들어와도 처리 중인 요청을 이어서 보여 준다", async () => {
    loginAs("operator");
    controlOutcomeSettings.force = "timeout";
    await requestControl({
      inverterId: "p-haessal1-inv5",
      item: "active_power",
      setting: { kind: "mppt" },
    });
    vi.setSystemTime(new Date(NOW.getTime() + 5000));
    const panel = await renderPanel("p-haessal1", 5);
    const progress = await within(panel).findByRole("status", {
      name: "제어 진행",
    });
    expect(progress).toHaveTextContent(/^요청→전송 중/);
    expect(
      within(panel).getByRole("button", { name: "설정 적용 요청" }),
    ).toBeDisabled();
  });
});
