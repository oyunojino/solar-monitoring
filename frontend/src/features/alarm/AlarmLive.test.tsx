import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alarm } from "@/api/types";
import { useBusinessSelection } from "@/features/business";
import { server } from "@/mocks/node";
import { loginAs } from "@/test/auth";
import { renderWithProviders } from "@/test/render";
import { AlarmLive } from "./AlarmLive";
import { NotificationLink } from "./NotificationLink";
import { MAX_POPUPS, useCriticalPopups } from "./popups";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const encoder = new TextEncoder();
/** 테스트가 원하는 때에 알람을 보내는 스트림 */
function controlledStream() {
  let send: (text: string) => void = () => {};
  let connected: () => void = () => {};
  const ready = new Promise<void>((r) => (connected = r));
  server.use(
    http.get(
      "*/api/alarms/stream",
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              send = (t) => c.enqueue(encoder.encode(t));
              connected();
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    ),
  );
  /** 연결된 뒤 알람 하나를 보낸다. */
  return async (alarm: Partial<Alarm>) => {
    await ready;
    await act(async () =>
      send(`id: ${alarm.id}\nevent: alarm\ndata: ${JSON.stringify(alarm)}\n\n`),
    );
  };
}

const alarm = (over: Partial<Alarm>): Partial<Alarm> => ({
  id: "demo-1",
  plantId: "p-haessal1",
  plantName: "햇살1발전소",
  inverterName: null,
  detail: "정전 감지",
  type: "grid_fault",
  level: "critical",
  occurredAt: new Date(2026, 11, 3, 11, 58, 30).toISOString(),
  resolvedAt: null,
  acknowledged: false,
  ack: null,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  useBusinessSelection.setState({ selectedId: null });
  useCriticalPopups.setState({ popups: [] });
});
afterEach(() => vi.useRealTimers());

describe("실시간 알람 (ALM-004)", () => {
  it("긴급 알람은 팝업으로 바로 읽히고, 이력에서 보기·닫기를 제공한다", async () => {
    const send = controlledStream();
    loginAs("admin");
    renderWithProviders(<AlarmLive />);
    await send(alarm({}));

    const popup = await screen.findByRole("alert");
    expect(popup).toHaveTextContent(
      "긴급 알람햇살1발전소 · 계통 이상정전 감지 · 12.03 11:58:30 발생",
    );
    expect(
      within(popup).getByRole("link", { name: "이력에서 보기" }),
    ).toHaveAttribute("href", "/history?ack=unacked&alarm=demo-1");
    // 팝업은 초점을 가져가지 않는다(화면 조작을 막지 않음).
    expect(document.activeElement).toBe(document.body);

    await userEvent
      .setup()
      .click(within(popup).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("경고·정보는 팝업 없이 알림 건수만 바뀐다", async () => {
    const send = controlledStream();
    loginAs("admin");
    renderWithProviders(
      <>
        <AlarmLive />
        <NotificationLink />
      </>,
    );
    const link = await screen.findByRole("link", {
      name: /알림, 미확인 \d+건/,
    });
    const before = Number(
      link.getAttribute("aria-label")!.match(/(\d+)건/)![1],
    );

    // 스트림이 알려 주면 건수를 다시 조회한다. 가짜 API 쪽 알람도 하나 늘린다.
    server.use(
      http.get("*/api/alarms/unread-count", () =>
        Response.json({
          total: before + 1,
          critical: 1,
          warning: 1,
          info: before - 1,
        }),
      ),
    );
    await send(alarm({ id: "demo-2", type: "comm_loss", level: "warning" }));
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: `알림, 미확인 ${before + 1}건` }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("팝업은 쌓이고 최대 개수를 넘으면 오래된 것부터 닫는다", () => {
    const { push } = useCriticalPopups.getState();
    for (let i = 1; i <= MAX_POPUPS + 2; i++)
      push(alarm({ id: `demo-${i}` }) as Alarm);
    push(alarm({ id: "demo-7" }) as Alarm);
    expect(useCriticalPopups.getState().popups.map((p) => p.id)).toEqual([
      "demo-7",
      "demo-6",
      "demo-5",
      "demo-4",
      "demo-3",
    ]);
  });
});
