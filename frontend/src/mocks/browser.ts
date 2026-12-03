import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";

const worker = setupWorker(...handlers);
let started: Promise<unknown> | null = null;

/** 여러 요청이 동시에 불러도 워커는 한 번만 시작한다. */
export function startMockWorker() {
  started ??= worker.start({ onUnhandledFrame: "bypass", quiet: true });
  return started;
}
