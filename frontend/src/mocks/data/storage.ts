/*
 * 서버 쪽 상태 흉내. 브라우저에서는 localStorage에 남겨 새로고침·재접속해도 유지한다.
 * 테스트(jsdom)에서는 매 테스트 전에 비운다.
 */
export function readStore(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStore(key: string, value: string | null) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없으면 저장하지 않는다.
  }
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = readStore(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
