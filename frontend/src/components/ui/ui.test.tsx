import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  DataTable,
  Dialog,
  ErrorState,
  Loading,
  Panel,
  StatCell,
  StatusBadge,
  Tabs,
} from ".";

describe("StatusBadge", () => {
  it.each([
    ["ok", "정상", "text-ok"],
    ["warning", "경고", "text-wa"],
    ["critical", "긴급", "text-cr"],
    ["info", "정보", "text-ac"],
    ["old", "OLD", "text-old"],
    ["neutral", "정지", "text-mu"],
  ] as const)(
    "%s는 색과 함께 '%s' 글자와 아이콘을 보여 준다",
    (tone, label, color) => {
      const { container } = render(<StatusBadge tone={tone} />);
      const badge = screen.getByText(label);
      expect(badge).toHaveClass(color);
      expect(container.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    },
  );

  it("글자를 바꿀 수 있다", () => {
    render(<StatusBadge tone="ok">운영중</StatusBadge>);
    expect(screen.getByText("운영중")).toBeInTheDocument();
  });
});

describe("Panel", () => {
  it("제목이 section의 이름이 된다", () => {
    render(<Panel title="발전소 현황">내용</Panel>);
    expect(
      screen.getByRole("region", { name: "발전소 현황" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "발전소 현황" }),
    ).toBeInTheDocument();
  });
});

describe("StatCell", () => {
  it("이름, 값, 단위, 설명을 보여 준다", () => {
    render(
      <StatCell
        label="현재 출력"
        value="2,526.1"
        unit="kW"
        note="OLD 1개소 제외"
      />,
    );
    for (const text of ["현재 출력", "2,526.1", "kW", "OLD 1개소 제외"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });
});

describe("Tabs", () => {
  function Example() {
    const [tab, setTab] = useState<"a" | "b" | "c">("a");
    return (
      <Tabs
        label="기간"
        value={tab}
        onChange={setTab}
        items={[
          { key: "a", label: "일간" },
          { key: "b", label: "월간" },
          { key: "c", label: "년간" },
        ]}
      >
        {tab} 내용
      </Tabs>
    );
  }

  it("누르면 선택이 바뀌고 패널이 탭과 연결된다", async () => {
    const user = userEvent.setup();
    render(<Example />);

    await user.click(screen.getByRole("tab", { name: "월간" }));

    expect(screen.getByRole("tab", { name: "월간" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tabpanel", { name: "월간" })).toHaveTextContent(
      "b 내용",
    );
  });

  it("화살표 키로 이동하고 끝에서 처음으로 돌아간다", async () => {
    const user = userEvent.setup();
    render(<Example />);

    await user.click(screen.getByRole("tab", { name: "일간" }));
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "년간" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "년간" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "일간" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("선택된 탭만 Tab 키로 들어갈 수 있다", () => {
    render(<Example />);
    expect(screen.getByRole("tab", { name: "일간" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("tab", { name: "월간" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
  });
});

describe("DataTable", () => {
  const columns = [
    {
      key: "name",
      header: "인버터",
      cell: (r: { id: string }) => r.id,
      align: "left" as const,
    },
    { key: "kw", header: "출력 (kW)", cell: () => "1.0" },
  ];

  it("표 이름과 열 머리를 갖는다", () => {
    render(
      <DataTable
        caption="인버터 현황"
        columns={columns}
        rows={[{ id: "INV-01" }]}
        rowKey={(r) => r.id}
      />,
    );
    expect(
      screen.getByRole("table", { name: "인버터 현황" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "출력 (kW)" })).toHaveClass(
      "text-right",
    );
    expect(screen.getByRole("cell", { name: "INV-01" })).toHaveClass(
      "text-left",
    );
  });

  it("행이 없으면 안내 문구를 보여 준다", () => {
    render(
      <DataTable
        caption="빈 표"
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
      />,
    );
    expect(
      screen.getByRole("cell", { name: "데이터가 없습니다." }),
    ).toBeInTheDocument();
  });
});

describe("상태 표시", () => {
  it("불러오는 중은 status로 알린다", () => {
    render(<Loading />);
    expect(screen.getByRole("status")).toHaveTextContent("불러오는 중");
  });

  it("오류는 alert로 알리고 다시 시도할 수 있다", async () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "데이터를 불러오지 못했습니다.",
    );
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("Dialog", () => {
  it("열리면 첫 입력으로 초점, Tab은 창 안에서, Esc로 닫고 초점을 돌려준다", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(<button type="button">열기</button>);
    screen.getByRole("button", { name: "열기" }).focus();
    rerender(
      <>
        <button type="button">열기</button>
        <Dialog title="설비 등록" description="설명" onClose={onClose}>
          <input aria-label="모델" />
          <button type="button">확인</button>
        </Dialog>
      </>,
    );
    const dialog = screen.getByRole("dialog", { name: "설비 등록" });
    expect(dialog).toHaveAccessibleDescription("설명");
    expect(screen.getByRole("textbox", { name: "모델" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "확인" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("textbox", { name: "모델" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<button type="button">열기</button>);
    expect(screen.getByRole("button", { name: "열기" })).toHaveFocus();
  });
});
