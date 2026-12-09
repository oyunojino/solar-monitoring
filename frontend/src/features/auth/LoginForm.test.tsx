import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAccessToken } from "@/api/token";
import { useBusinessSelection } from "@/features/business";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { LoginForm } from "./LoginForm";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  next: null as string | null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () =>
    new URLSearchParams(nav.next ? { next: nav.next } : {}),
}));

beforeEach(() => {
  nav.replace.mockReset();
  nav.next = null;
});

const idInput = () => screen.getByLabelText("아이디");
const pwInput = () => screen.getByLabelText("비밀번호");
const submit = () => screen.getByRole("button", { name: "로그인" });

describe("로그인 화면 (AUTH-003)", () => {
  it("로그인하면 원래 가려던 화면으로 이동한다", async () => {
    nav.next = "/control";
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.type(idInput(), "operator");
    await user.type(pwInput(), "demo1234");
    await user.click(submit());

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/control"));
    expect(getAccessToken()).not.toBeNull();
  });

  it("외부 주소로는 이동하지 않는다", async () => {
    nav.next = "https://evil.example";
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.click(
      screen.getByRole("button", { name: "고객 체험 계정 입력" }),
    );
    await user.click(submit());

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard"));
  });

  it("빈 칸이면 요청하지 않고 입력란에 안내한다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.click(submit());

    expect(idInput()).toHaveAttribute("aria-invalid", "true");
    expect(idInput()).toHaveAccessibleDescription("아이디를 입력하세요.");
    expect(pwInput()).toHaveAccessibleDescription("비밀번호를 입력하세요.");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("아이디나 비밀번호가 틀리면 알린다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.type(idInput(), "admin");
    await user.type(pwInput(), "wrong");
    await user.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "아이디 또는 비밀번호가 올바르지 않습니다.",
    );
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("아이디 저장을 켜면 다음 방문 때 아이디가 채워진다", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<LoginForm />);

    await user.click(
      screen.getByRole("button", { name: "운영자 체험 계정 입력" }),
    );
    await user.click(screen.getByRole("checkbox", { name: "아이디 저장" }));
    await user.click(submit());
    await waitFor(() => expect(nav.replace).toHaveBeenCalled());
    unmount();

    renderWithProviders(<LoginForm />);
    expect(idInput()).toHaveValue("operator");
    expect(pwInput()).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "아이디 저장" })).toBeChecked();
  });

  it("아이디 저장을 끄고 로그인하면 저장한 아이디를 지운다", async () => {
    localStorage.setItem("login:saved-id", "admin");
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    expect(idInput()).toHaveValue("admin");
    await user.click(screen.getByRole("checkbox", { name: "아이디 저장" }));
    await user.type(pwInput(), "demo1234");
    await user.click(submit());

    await waitFor(() =>
      expect(localStorage.getItem("login:saved-id")).toBeNull(),
    );
  });

  it("로그인 화면에 오면 이전 계정의 사업자 선택을 지운다", () => {
    useBusinessSelection.setState({ selectedId: "biz-narae" });
    renderWithProviders(<LoginForm />);
    expect(useBusinessSelection.getState().selectedId).toBeNull();
  });

  it("이미 로그인한 상태면 바로 이동한다", async () => {
    loginAs("admin");
    renderWithProviders(<LoginForm />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard"));
  });
});

describe("데모 안내", () => {
  const NOTE = /모든 데이터는 브라우저 안의 가짜 API가 만든 가상 값입니다/;

  it("가짜 API를 쓰면 가상 데이터임을 알린다", () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "enabled");
    renderWithProviders(<LoginForm />);
    expect(screen.getByRole("group", { name: "체험 계정" })).toHaveTextContent(
      NOTE,
    );
    vi.unstubAllEnvs();
  });

  it("백엔드에 연결하면 시뮬레이터 데이터임을 알린다", () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "");
    renderWithProviders(<LoginForm />);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "체험 계정" })).toHaveTextContent(
      "모든 데이터는 시뮬레이터가 만든 가상 값입니다.",
    );
    vi.unstubAllEnvs();
  });
});
