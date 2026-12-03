import { setAccessToken } from "@/api/token";
import { db } from "@/mocks/data/db";

/** 테스트용: 체험 계정으로 로그인한 상태를 만든다(액세스 토큰 + 리프레시 세션). */
export function loginAs(loginId: "admin" | "operator" | "customer") {
  const me = db.userByLoginId(loginId);
  setAccessToken(db.issueAccessToken(me.id));
  db.startRefreshSession(me.id);
  return me;
}
