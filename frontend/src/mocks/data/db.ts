import type { Business, Me, UnreadAlarmCount } from "@/api/types";

/** 가상 데이터. 실제 회사, 고객, 설비와 관계없다. */
export const BUSINESSES: Business[] = [
  { id: "biz-gaon", name: "가온에너지(가상)" },
  { id: "biz-narae", name: "나래솔라(가상)" },
];

/** 체험 계정. 공개 포트폴리오용이라 비밀번호도 공개한다. */
export { DEMO_PASSWORD } from "@/features/auth/demo-accounts";
import { DEMO_PASSWORD } from "@/features/auth/demo-accounts";

type Account = Me & { loginId: string; password: string };

const ACCOUNTS: Account[] = [
  {
    id: "u-admin",
    loginId: "admin",
    password: DEMO_PASSWORD,
    name: "김관리",
    role: "admin",
    businessId: "biz-gaon",
  },
  {
    id: "u-operator",
    loginId: "operator",
    password: DEMO_PASSWORD,
    name: "이운영",
    role: "operator",
    businessId: "biz-gaon",
  },
  {
    id: "u-customer",
    loginId: "customer",
    password: DEMO_PASSWORD,
    name: "박고객",
    role: "customer",
    businessId: "biz-narae",
  },
];

export const UNREAD_ALARMS: Record<string, UnreadAlarmCount> = {
  "biz-gaon": { total: 3, critical: 1, warning: 1, info: 1 },
  "biz-narae": { total: 1, critical: 0, warning: 1, info: 0 },
};

/** 토큰 유효 시간(가짜 API 값). 실제 값은 백엔드에서 정한다. */
export const ACCESS_TOKEN_TTL_SEC = 15 * 60;
export const REFRESH_TOKEN_TTL_SEC = 7 * 24 * 60 * 60;

/*
 * 서버 쪽 상태 흉내. 브라우저에서는 localStorage에 남겨 새로고침·재접속해도 유지한다.
 * - mock:refresh-session: 리프레시 토큰 세션(실서버에서는 HttpOnly 쿠키 + 서버 저장소)
 * - mock:admin-business: 관리자가 마지막으로 고른 사업자
 */
const REFRESH_KEY = "mock:refresh-session";
const ADMIN_BUSINESS_KEY = "mock:admin-business";

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없으면 메모리에만 둔다.
  }
}

type RefreshSession = { userId: string; expiresAt: number };

let accounts: Account[] = [];

export function resetDb() {
  accounts = ACCOUNTS.map((a) => ({ ...a }));
  const savedBusiness = read(ADMIN_BUSINESS_KEY);
  const admin = accounts.find((a) => a.role === "admin");
  if (
    admin &&
    savedBusiness &&
    BUSINESSES.some((b) => b.id === savedBusiness)
  ) {
    admin.businessId = savedBusiness;
  }
}
resetDb();

const toMe = ({ id, name, role, businessId }: Account): Me => ({
  id,
  name,
  role,
  businessId,
});

/* 가짜 토큰 형식: mock-access.<userId>.<만료 시각 ms> */
const ACCESS_PREFIX = "mock-access.";

export const db = {
  findAccount(loginId: string, password: string): Me | null {
    const account = accounts.find(
      (a) => a.loginId === loginId && a.password === password,
    );
    return account ? toMe(account) : null;
  },

  user(userId: string): Me | null {
    const account = accounts.find((a) => a.id === userId);
    return account ? toMe(account) : null;
  },

  userByLoginId(loginId: string): Me {
    return toMe(accounts.find((a) => a.loginId === loginId)!);
  },

  issueAccessToken(userId: string, now = Date.now()): string {
    return `${ACCESS_PREFIX}${userId}.${now + ACCESS_TOKEN_TTL_SEC * 1000}`;
  },

  /** Authorization 헤더의 토큰으로 사용자를 찾는다. 없거나 만료되면 null. */
  userFromToken(authorization: string | null, now = Date.now()): Me | null {
    const token = authorization?.replace(/^Bearer /, "") ?? "";
    if (!token.startsWith(ACCESS_PREFIX)) return null;
    const [userId, expiresAt] = token.slice(ACCESS_PREFIX.length).split(".");
    if (!(Number(expiresAt) > now)) return null;
    return this.user(userId);
  },

  startRefreshSession(userId: string, now = Date.now()) {
    const session: RefreshSession = {
      userId,
      expiresAt: now + REFRESH_TOKEN_TTL_SEC * 1000,
    };
    write(REFRESH_KEY, JSON.stringify(session));
  },

  refreshSessionUser(now = Date.now()): Me | null {
    try {
      const session = JSON.parse(
        read(REFRESH_KEY) ?? "null",
      ) as RefreshSession | null;
      if (!session || session.expiresAt <= now) return null;
      return this.user(session.userId);
    } catch {
      return null;
    }
  },

  endRefreshSession() {
    write(REFRESH_KEY, null);
  },

  setBusiness(userId: string, businessId: string): Me {
    const account = accounts.find((a) => a.id === userId)!;
    account.businessId = businessId;
    if (account.role === "admin") write(ADMIN_BUSINESS_KEY, businessId);
    return toMe(account);
  },

  /** 계정에서 볼 수 있는 사업자. 관리자는 전체, 나머지는 소속 사업자만. */
  businessesFor(me: Me): Business[] {
    return me.role === "admin"
      ? BUSINESSES
      : BUSINESSES.filter((b) => b.id === me.businessId);
  },

  canAccessBusiness(me: Me, businessId: string): boolean {
    return this.businessesFor(me).some((b) => b.id === businessId);
  },
};
