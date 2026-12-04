/** Server-Sent Events 메시지 하나 */
export type SseMessage = { id: string | null; event: string; data: string };

/**
 * text/event-stream 본문을 읽어 메시지마다 onMessage를 부른다.
 * 주석(":"으로 시작), retry 줄은 무시한다. 스트림이 끝나면 돌아온다.
 * EventSource는 Authorization 헤더를 보낼 수 없어 fetch 스트림을 직접 읽는다.
 */
export async function readEventStream(
  body: ReadableStream<Uint8Array>,
  onMessage: (message: SseMessage) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let id: string | null = null;
  let event = "message";
  let data: string[] = [];

  const dispatch = () => {
    if (data.length) onMessage({ id, event, data: data.join("\n") });
    id = null;
    event = "message";
    data = [];
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line === "") dispatch();
      else if (line.startsWith(":")) continue;
      else {
        const colon = line.indexOf(":");
        const field = colon === -1 ? line : line.slice(0, colon);
        const raw = colon === -1 ? "" : line.slice(colon + 1);
        const v = raw.startsWith(" ") ? raw.slice(1) : raw;
        if (field === "id") id = v;
        else if (field === "event") event = v;
        else if (field === "data") data.push(v);
      }
    }
  }
}
