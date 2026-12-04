import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMlpeLayout } from "@/api/mlpe";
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

const open = async (plant: string) => {
  loginAs("admin");
  nav.search = `plant=${plant}&tab=mlpe`;
  renderWithProviders(<PlantAdminPage />);
};
const grid = (zone = "A구역") =>
  screen.findByRole("group", { name: `${zone} 모듈 배치` });
const cell = (r: number, c: number) =>
  screen.getByRole("button", { name: new RegExp(`^${r}행 ${c}열,`) });

describe("MLPE 구성 편집 (EDIT-002)", () => {
  it("구역별 격자: 스트링·연결 순서·모듈 이름, 편집 전에는 칸을 누를 수 없다", async () => {
    await open("p-haessal2");
    const g = await grid();
    expect(within(g).getAllByRole("button")).toHaveLength(24);
    expect(cell(1, 1)).toHaveAccessibleName("1행 1열, 스트링 1, 순서 1, M01");
    expect(cell(1, 1)).toHaveTextContent("S1→1M01");
    expect(cell(1, 8)).toHaveTextContent("S1끝8M08");
    expect(cell(1, 1)).toBeDisabled();
    expect(
      screen.getByText("모듈 정격 550 W · 연결 24 / 24"),
    ).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "A구역 스트링" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "스트링 18개 · 4.4 kW편집",
      "스트링 28개 · 4.4 kW편집",
      "스트링 38개 · 4.4 kW편집",
      "+ 스트링 추가",
    ]);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "B구역" }));
    expect(await grid("B구역")).toBeInTheDocument();
    expect(cell(1, 1)).toHaveAccessibleName("1행 1열, 스트링 4, 순서 1, M25");
  });

  it("스트링 편집(키보드): Delete로 빼고 저장, 빈 칸을 새 스트링으로 Enter", async () => {
    const user = userEvent.setup();
    await open("p-haessal2");
    await grid();
    await user.click(screen.getByRole("button", { name: "스트링 1 편집" }));
    expect(
      screen.getByRole("region", { name: "스트링 1 연결" }),
    ).toHaveTextContent("스트링 1 편집 중 · 8개");
    expect(cell(2, 1)).toBeDisabled(); // 다른 스트링
    cell(1, 8).focus();
    await user.keyboard("{Delete}");
    expect(
      screen.getByRole("region", { name: "스트링 1 연결" }),
    ).toHaveTextContent("7개");
    expect(cell(1, 8)).toHaveAccessibleName("1행 8열, 미연결");
    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(
      await screen.findByText("✓ 스트링 1 연결을 저장했습니다."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("모듈 정격 550 W · 연결 23 / 24"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+ 스트링 추가" }));
    expect(
      screen.getByRole("region", { name: "스트링 7 연결" }),
    ).toHaveTextContent("스트링 7 새로 연결 중 · 0개");
    expect(screen.getByRole("button", { name: "완료" })).toBeDisabled();
    cell(1, 8).focus();
    await user.keyboard("{Enter}");
    expect(cell(1, 8)).toHaveAccessibleName("1행 8열, 스트링 7, 순서 1");
    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(
      await screen.findByText("✓ 스트링 7 연결을 저장했습니다."),
    ).toBeInTheDocument();
    const layout = await getMlpeLayout("p-haessal2");
    expect(layout.stringCount).toBe(7);
    expect(
      layout.modules.find(
        (m) => m.row === 0 && m.col === 7 && m.zoneId === "z1",
      ),
    ).toMatchObject({
      stringNo: 7,
      order: 1,
    });
  });

  it("초기화하면 다시 연결하고, 취소하면 저장 값으로 돌아간다", async () => {
    const user = userEvent.setup();
    await open("p-haessal2");
    await grid();
    await user.click(screen.getByRole("button", { name: "스트링 2 편집" }));
    await user.click(screen.getByRole("button", { name: "초기화" }));
    expect(
      screen.getByRole("region", { name: "스트링 2 연결" }),
    ).toHaveTextContent("초기화 후 다시 연결 중 · 0개");
    expect(
      screen.getByRole("group", { name: "연결 방식" }),
    ).toBeInTheDocument();
    expect(cell(2, 1)).toHaveAccessibleName("2행 1열, 미연결");
    await user.click(screen.getByRole("button", { name: "취소" }));
    expect(cell(2, 1)).toHaveAccessibleName("2행 1열, 스트링 2, 순서 1, M09");
  });

  it("MLPE가 없는 발전소: 구성 시작 → 구역 추가 → 드래그로 스트링", async () => {
    const user = userEvent.setup();
    await open("p-haessal1");
    await user.click(
      await screen.findByRole("button", { name: "MLPE 구성 시작" }),
    );
    const add = screen.getByRole("region", { name: "구역 추가" });
    expect(within(add).getByRole("textbox", { name: "구역명" })).toHaveValue(
      "A구역",
    );
    await user.click(within(add).getByRole("button", { name: "추가" }));
    expect(
      await screen.findByText("✓ 구역을 추가했습니다: A구역"),
    ).toBeInTheDocument();
    const g = await grid();
    expect(within(g).getAllByRole("button")).toHaveLength(32);

    await user.click(screen.getByRole("button", { name: "+ 스트링 추가" }));
    expect(
      screen.getByRole("button", { name: "1. 드래그로 긋기" }),
    ).toHaveAttribute("aria-pressed", "true");
    // (0,0)에서 눌러 (0,3)까지 끈다. 건너뛴 칸은 채운다.
    fireEvent.pointerDown(cell(1, 1), { button: 0 });
    const target = cell(1, 4);
    // jsdom에는 좌표로 요소를 찾는 기능이 없어 끈 위치의 칸을 돌려준다.
    document.elementFromPoint = () => target;
    fireEvent.pointerMove(g, { buttons: 1 });
    fireEvent.pointerUp(g);
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    expect(
      screen.getByRole("region", { name: "스트링 1 연결" }),
    ).toHaveTextContent("4개");
    expect(cell(1, 3)).toHaveAccessibleName("1행 3열, 스트링 1, 순서 3");
    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(
      await screen.findByText("✓ 스트링 1 연결을 저장했습니다."),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "A구역 스트링" })).getAllByRole(
        "listitem",
      )[0],
    ).toHaveTextContent("스트링 14개 · 2.2 kW");
    expect(cell(1, 1)).toHaveAccessibleName("1행 1열, 스트링 1, 순서 1, M01");
  });

  it("구역 편집: 연결 모듈이 밖으로 나가면, 이름이 겹치면 완료할 수 없다", async () => {
    const user = userEvent.setup();
    await open("p-haessal2");
    await grid();
    await user.click(screen.getByRole("button", { name: "구역 편집" }));
    const form = screen.getByRole("region", { name: "A구역 편집" });
    const rows = within(form).getByRole("spinbutton", { name: "행 (1~8)" });
    await user.clear(rows);
    await user.type(rows, "2");
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "연결된 모듈 8개가 격자 밖으로 나갑니다. 먼저 연결을 해제하세요.",
    );
    expect(within(form).getByRole("button", { name: "완료" })).toBeDisabled();
    await user.clear(rows);
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "행은 1~8 사이 정수로 입력하세요.",
    );
    await user.type(rows, "5");
    const name = within(form).getByRole("textbox", { name: "구역명" });
    await user.clear(name);
    await user.type(name, "B구역");
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "이미 있는 구역명입니다.",
    );
    await user.clear(name);
    await user.type(name, "동쪽");
    await user.click(within(form).getByRole("button", { name: "완료" }));
    expect(
      await screen.findByText("✓ 구역을 저장했습니다: 동쪽"),
    ).toBeInTheDocument();
    expect(screen.getByText("동쪽 · 격자 5행 × 8열")).toBeInTheDocument();
    await waitFor(async () =>
      expect((await getMlpeLayout("p-haessal2")).zones[0]).toMatchObject({
        name: "동쪽",
        rows: 5,
      }),
    );
  });
});
