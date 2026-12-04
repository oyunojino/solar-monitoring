import { describe, expect, it } from "vitest";
import { readEventStream, type SseMessage } from "./sse";

function streamOf(chunks: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((chunk) => c.enqueue(encoder.encode(chunk)));
      c.close();
    },
  });
}

describe("SSE 읽기", () => {
  it("id, event, data를 메시지로 나누고 주석·retry는 무시한다", async () => {
    const messages: SseMessage[] = [];
    await readEventStream(
      streamOf([
        "retry: 3000\n: connected\n\n",
        "id: demo-1\nevent: alarm\nda",
        'ta: {"a":1}\n\n: ping\n\n',
        "data: 첫 줄\ndata: 둘째 줄\n\n",
      ]),
      (m) => messages.push(m),
    );
    expect(messages).toEqual([
      { id: "demo-1", event: "alarm", data: '{"a":1}' },
      { id: null, event: "message", data: "첫 줄\n둘째 줄" },
    ]);
  });
});
