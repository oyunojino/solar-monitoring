import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";

const worker = setupWorker(...handlers);
let started: Promise<unknown> | null = null;

/**
 * 새로고침하면 가짜 API 워커가 남은 탭이 없다고 보고 스스로 등록을 해제한다.
 * 새 페이지의 MSW가 해제 중인 등록에 update()를 부르고 실패를 처리하지 않아
 * "Failed to update a ServiceWorker ... Not found"가 처리되지 않은 오류로 남는다(동작에는 영향 없음).
 * 이 오류만 걸러 낸다.
 */
export const isWorkerUpdateRace = (reason: unknown) =>
  reason instanceof Error &&
  reason.message.includes("Failed to update a ServiceWorker") &&
  reason.message.includes("mockServiceWorker.js");

/** 여러 요청이 동시에 불러도 워커는 한 번만 시작한다. */
export function startMockWorker() {
  if (!started) {
    window.addEventListener("unhandledrejection", (e) => {
      if (isWorkerUpdateRace(e.reason)) e.preventDefault();
    });
    started = worker.start({ onUnhandledFrame: "bypass", quiet: true });
  }
  return started;
}
