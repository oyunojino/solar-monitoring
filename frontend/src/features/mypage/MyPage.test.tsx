import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { MyPage } from "./MyPage";

vi.mock("next/navigation", () => ({
  usePathname: () => "/mypage",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  useBusinessSelection.setState({ selectedId: null });
});
afterEach(() => vi.useRealTimers());

const facts = (region: HTMLElement) =>
  within(region)
    .getAllByRole("term")
    .map((dt) => `${dt.textContent}=${dt.nextElementSibling?.textContent}`);

describe("마이페이지 (MY-001 ~ 003)", () => {
  it("운영자: 내 정보, 소속 상세, 담당 발전소와 상태", async () => {
    loginAs("operator");
    renderWithProviders(<MyPage />);
    const me = await screen.findByRole("region", { name: "내 정보" });
    expect(facts(me)).toEqual([
      "소속=가온에너지(가상)",
      "아이디=operator",
      "이름=이운영",
      "전화번호=010-0000-0002",
      "이메일=operator@example.com",
    ]);
    expect(facts(screen.getByRole("region", { name: "소속 상세" }))).toEqual([
      "상호명=가온에너지(가상)",
      "사업자 종류=법인",
      "사업자 유형=발전사업자",
      "사업자등록번호=000-00-00001",
      "대표자=가온대표(가상)",
      "대표번호=000-000-0001",
      "주소=전남 해남군 (가상 주소)",
      "대표이메일=info@gaon.example.com",
    ]);
    const table = await screen.findByRole("table", { name: "내 발전소" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((r) => within(r).getAllByRole("cell")[1].textContent),
    ).toEqual(["들녘발전소", "바람골발전소", "햇살1발전소", "햇살2발전소"]);
    // 상태는 아이콘과 글자로
    expect(within(rows[1]).getAllByRole("cell")[0]).toHaveTextContent("긴급");
    expect(
      within(rows[2]).getByRole("link", { name: "햇살1발전소" }),
    ).toHaveAttribute("href", "/plants?plant=p-haessal1");
    expect(
      screen.queryByText("관리자는 상단에서 사업자 전환"),
    ).not.toBeInTheDocument();
  });

  it("관리자는 사업자 전환 안내", async () => {
    loginAs("admin");
    renderWithProviders(<MyPage />);
    expect(
      await screen.findByText("관리자는 상단에서 사업자 전환"),
    ).toBeInTheDocument();
  });
});
