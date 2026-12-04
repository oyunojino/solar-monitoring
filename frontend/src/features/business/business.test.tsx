import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Me } from "@/api/types";
import { AppShell } from "@/components/layout";
import { db } from "@/mocks/data/db";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { businessQueryKey, resolveBusinessId } from "./hooks";
import { useBusinessSelection } from "./store";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn() }),
}));

const admin: Me = {
  id: "a",
  name: "관리",
  role: "admin",
  businessId: "biz-gaon",
};
const operator: Me = {
  id: "o",
  name: "운영",
  role: "operator",
  businessId: "biz-gaon",
};

beforeEach(() => {
  useBusinessSelection.setState({ selectedId: null });
  loginAs("admin");
});

describe("조회 기준 사업자 (MY-004)", () => {
  it("관리자는 이 탭에서 고른 사업자가 없으면 서버가 기억한 마지막 사업자로 시작한다", () => {
    expect(resolveBusinessId(admin, null)).toBe("biz-gaon");
    expect(resolveBusinessId(admin, "biz-narae")).toBe("biz-narae");
  });

  it("관리자가 아니면 고른 값이 있어도 소속 사업자로 고정된다", () => {
    expect(resolveBusinessId(operator, "biz-narae")).toBe("biz-gaon");
  });

  it("사용자 정보를 모르면 정하지 않는다", () => {
    expect(resolveBusinessId(undefined, "biz-narae")).toBeUndefined();
  });

  it("query key에 사업자 ID가 들어간다", () => {
    expect(businessQueryKey("biz-gaon", "alarms")).toEqual([
      "business",
      "biz-gaon",
      "alarms",
    ]);
  });
});

describe("헤더 사업자 선택과 알림", () => {
  it("관리자가 사업자를 바꾸면 서버에 저장하고 알림 건수를 다시 조회한다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell>내용</AppShell>);

    const select = await screen.findByRole("combobox", { name: "사업자 선택" });
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["사업자: 가온에너지(가상)", "사업자: 나래솔라(가상)"]);
    expect(select).toHaveValue("biz-gaon");
    expect(
      await screen.findByRole("link", { name: "알림, 미확인 3건" }),
    ).toBeInTheDocument();

    await user.selectOptions(select, "biz-narae");

    expect(
      await screen.findByRole("link", { name: "알림, 미확인 1건" }),
    ).toBeInTheDocument();
    expect(useBusinessSelection.getState().selectedId).toBe("biz-narae");
    expect(
      JSON.parse(sessionStorage.getItem("business-selection")!).state
        .selectedId,
    ).toBe("biz-narae");
    await waitFor(() =>
      expect(db.userByLoginId("admin").businessId).toBe("biz-narae"),
    );
  });

  it("새로고침 후에는 이 탭에서 골랐던 사업자를 유지한다", async () => {
    useBusinessSelection.setState({ selectedId: "biz-narae" });
    renderWithProviders(<AppShell>내용</AppShell>);

    expect(
      await screen.findByRole("combobox", { name: "사업자 선택" }),
    ).toHaveValue("biz-narae");
  });

  it("운영자와 고객에게는 선택기가 없고 소속 사업자의 알림만 본다", async () => {
    loginAs("customer");
    renderWithProviders(<AppShell>내용</AppShell>);

    expect(
      await screen.findByRole("link", { name: "알림, 미확인 1건" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "사업자 선택" }),
    ).not.toBeInTheDocument();
  });

  it("알림 버튼은 미확인 알람 이력으로 이동한다", async () => {
    renderWithProviders(<AppShell>내용</AppShell>);
    expect(await screen.findByRole("link", { name: /^알림/ })).toHaveAttribute(
      "href",
      "/history?ack=unacked",
    );
  });
});
