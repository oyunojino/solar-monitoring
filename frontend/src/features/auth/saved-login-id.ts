/** 아이디 저장(AUTH-003). 아이디만 저장하고 비밀번호는 저장하지 않는다. */
const KEY = "login:saved-id";

export function readSavedLoginId(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeSavedLoginId(loginId: string | null) {
  try {
    if (loginId) localStorage.setItem(KEY, loginId);
    else localStorage.removeItem(KEY);
  } catch {
    // 저장할 수 없으면 무시한다.
  }
}
