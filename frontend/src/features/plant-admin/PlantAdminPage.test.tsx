import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { PlantAdminPage } from "./PlantAdminPage";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/plants",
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

const listTable = () => screen.findByRole("table", { name: "발전소 목록" });

describe("발전소 목록·검색 (PLNT-001)", () => {
  it("목록과 첫 발전소, 주소를 실제 조건으로", async () => {
    loginAs("operator");
    nav.search = "";
    renderWithProviders(<PlantAdminPage />);
    const table = await listTable();
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((r) =>
        within(r)
          .getAllByRole("cell")
          .map((c) => c.textContent)
          .join("|"),
      ),
    ).toEqual([
      expect.stringMatching(/들녘발전소\|충남 서산시\|[\d,]+\.\d$/),
      expect.stringMatching(/^.*바람골발전소/),
      expect.stringMatching(/^.*햇살1발전소\|전남 해남군\|998\.0$/),
      expect.stringMatching(/^.*햇살2발전소/),
    ]);
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        "/admin/plants?plant=p-deulnyeok",
        { scroll: false },
      ),
    );
  });

  it("이름·지역은 [조회]로 주소에 반영한다", async () => {
    const user = userEvent.setup();
    loginAs("operator");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PlantAdminPage />);
    await listTable();
    await user.type(
      screen.getByRole("textbox", { name: "발전소명 검색" }),
      "햇살",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "지역" }),
      "전북",
    );
    expect(nav.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "조회" }));
    expect(nav.push).toHaveBeenCalledWith(
      `/admin/plants?q=${encodeURIComponent("햇살")}&province=${encodeURIComponent("전북")}`,
      { scroll: false },
    );
  });

  it("조건에 맞는 발전소가 없으면 안내", async () => {
    loginAs("operator");
    nav.search = "q=없는이름";
    renderWithProviders(<PlantAdminPage />);
    expect(
      await screen.findByText("조건에 맞는 발전소가 없습니다."),
    ).toBeInTheDocument();
    expect(screen.getByText("발전소를 선택하세요.")).toBeInTheDocument();
  });
});

describe("발전소 상세 (PLNT-002)", () => {
  it("운영자·고객은 읽기 전용과 설비 구성, 관리자 전용 버튼은 없다", async () => {
    loginAs("customer");
    nav.search = "plant=p-gangbyeon";
    renderWithProviders(<PlantAdminPage />);
    const panel = await screen.findByRole("region", {
      name: "강변발전소 관리",
    });
    expect(
      await within(panel).findByText(
        "발전소 정보 수정은 관리자만 할 수 있습니다.",
      ),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText("계약유형").nextSibling?.textContent,
    ).toMatch(/고정가격계약|현물\(SMP\+REC\)/);
    const equipment = within(panel).getByRole("region", { name: "설비 구성" });
    expect(equipment).toHaveTextContent(
      /인버터\d+대 · 정격 합계 [\d,]+\.\d kW/,
    );
    expect(equipment).toHaveTextContent("MLPE모듈 48개");
    expect(
      screen.queryByRole("button", { name: "발전소 등록" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "저장" }),
    ).not.toBeInTheDocument();
  });
});

describe("발전소 등록·수정 (PLNT-003)", () => {
  it("관리자는 수정·저장하고, 입력 오류는 칸 아래에 알린다", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PlantAdminPage />);
    const form = await screen.findByRole("form", {
      name: "햇살1발전소 기본 정보",
    });
    const capacity = within(form).getByRole("textbox", {
      name: "설비용량 (kW)",
    });
    expect(capacity).toHaveValue("998.0");
    await user.clear(capacity);
    await user.type(capacity, "12.34");
    await user.click(within(form).getByRole("button", { name: "저장" }));
    expect(capacity).toHaveAttribute("aria-invalid", "true");
    expect(capacity).toHaveAccessibleDescription(
      "숫자를 소수 첫째 자리까지 입력하세요.",
    );
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "입력 값을 확인하세요.",
    );

    await user.clear(capacity);
    await user.type(capacity, "900");
    expect(capacity).toHaveAttribute("aria-invalid", "false");
    await user.selectOptions(
      within(form).getByRole("combobox", { name: "계약유형" }),
      "spot",
    );
    expect(
      within(form).getByRole("textbox", { name: "계약 단가 (원/kWh)" }),
    ).toBeDisabled();
    await user.click(within(form).getByRole("button", { name: "저장" }));
    expect(await within(form).findByRole("status")).toHaveTextContent(
      "✓ 저장했습니다.",
    );
    expect(
      await within(
        screen.getByRole("table", { name: "발전소 목록" }),
      ).findByText("900.0"),
    ).toBeInTheDocument();
  });

  it("이름 중복은 저장 전에 막는다", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PlantAdminPage />);
    const form = await screen.findByRole("form", {
      name: "햇살1발전소 기본 정보",
    });
    const name = within(form).getByRole("textbox", { name: "발전소명" });
    await user.clear(name);
    await user.type(name, "햇살2발전소");
    await user.click(within(form).getByRole("button", { name: "저장" }));
    expect(name).toHaveAccessibleDescription("이미 있는 발전소명입니다.");
  });

  it("발전소 등록: 등록하면 새 발전소를 고른다", async () => {
    const user = userEvent.setup();
    loginAs("admin");
    nav.search = "plant=p-haessal1";
    renderWithProviders(<PlantAdminPage />);
    await listTable();
    await user.click(screen.getByRole("button", { name: "발전소 등록" }));
    const form = screen.getByRole("form", { name: "발전소 등록" });
    await user.type(
      within(form).getByRole("textbox", { name: "발전소명" }),
      "새빛발전소",
    );
    await user.type(
      within(form).getByRole("textbox", { name: "위치" }),
      "충북 청주시",
    );
    await user.type(
      within(form).getByRole("textbox", { name: "설비용량 (kW)" }),
      "300",
    );
    await user.type(within(form).getByLabelText("준공일"), "2026-11-02");
    await user.type(
      within(form).getByRole("textbox", { name: "계약 단가 (원/kWh)" }),
      "160",
    );
    await user.click(within(form).getByRole("button", { name: "등록" }));
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith("/admin/plants?plant=p-new1", {
        scroll: false,
      }),
    );
  });
});
