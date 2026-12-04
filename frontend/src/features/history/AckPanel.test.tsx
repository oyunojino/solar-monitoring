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
  nav.replace.mockReset();
  nav.push.mockReset();
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => vi.useRealTimers());

const BASE = "tab=alarm&from=2026-11-04&to=2026-12-03";

function renderPage(
  search: string,
  role: "admin" | "operator" | "customer" = "admin",
) {
  loginAs(role);
  nav.search = search;
  return renderWithProviders(<AlarmHistory />);
}

const panel = () => screen.findByRole("region", { name: "알람 확인·조치" });

describe("알람 확인·조치 (ALM-002)", () => {
  it("행을 고르면 주소에 남기고(기록 없이) 선택을 알린다", async () => {
    const user = userEvent.setup();
    renderPage(BASE);
    expect(await panel()).toHaveTextContent("목록에서 알람을 선택하면");
    await user.click(
      await screen.findByRole("button", {
        name: "12.03 11:30:00 바람골발전소 계통 이상 미확인",
      }),
    );
    expect(nav.replace).toHaveBeenCalledWith(`/history?${BASE}&alarm=al-1`, {
      scroll: false,
    });
  });

  it("미확인 알람: 조치 내용은 필수이고 확인 처리하면 확인 기록으로 바뀐다", async () => {
    const user = userEvent.setup();
    renderPage(`${BASE}&ack=unacked&alarm=al-2`, "operator");
    const region = await panel();
    expect(
      await within(region).findByText("들녘발전소 · 통신 두절"),
    ).toBeInTheDocument();
    expect(region).toHaveTextContent("해제 전");
    expect(
      screen.getByRole("button", { name: /들녘발전소 통신 두절 미확인/ }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(within(region).getByRole("button", { name: "확인 처리" }));
    const memo = within(region).getByRole("textbox", { name: /조치 내용/ });
    expect(memo).toHaveAttribute("aria-invalid", "true");
    expect(region).toHaveTextContent("조치 내용을 입력하세요.");
    expect(memo).toHaveAttribute("maxLength", "500");

    await user.type(memo, "통신 모뎀 재부팅");
    expect(region).toHaveTextContent("필수 · 9 / 500자");
    await user.click(within(region).getByRole("button", { name: "확인 처리" }));

    await within(region).findByText("확인 처리했습니다.");
    const dl = within(region).getByLabelText("확인 기록");
    expect(dl).toHaveTextContent(
      "확인자이운영확인 시각12.03 12:00:00조치 내용통신 모뎀 재부팅",
    );
    // 미확인 목록에서는 빠지지만 처리 결과는 계속 보인다.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /들녘발전소 통신 두절 미확인/ }),
      ).not.toBeInTheDocument(),
    );
    expect(within(region).getByLabelText("확인 기록")).toBeInTheDocument();
  });

  it("이미 확인한 알람은 기록만 보여 준다", async () => {
    renderPage(`${BASE}&alarm=al-5`);
    const region = await panel();
    const dl = await within(region).findByLabelText("확인 기록");
    expect(dl).toHaveTextContent(
      /^확인자.+확인 시각\d\d\.\d\d \d\d:\d\d:\d\d조치 내용.+$/,
    );
    expect(within(region).queryByRole("textbox")).not.toBeInTheDocument();
    expect(region).toHaveTextContent(/발생 · \d\d\.\d\d \d\d:\d\d:\d\d 해제/);
  });

  it("고객은 확인·조치 영역이 없고 행을 고를 수 없다", async () => {
    renderPage(BASE, "customer");
    await screen.findByRole("table", { name: "알람 이력" });
    expect(
      screen.queryByRole("region", { name: "알람 확인·조치" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { pressed: false }),
    ).not.toBeInTheDocument();
  });
});
