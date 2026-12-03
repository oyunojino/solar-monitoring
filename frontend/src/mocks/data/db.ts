import type { Business, Me, UnreadAlarmCount } from "@/api/types";

/** 가상 데이터. 실제 회사, 고객, 설비와 관계없다. */
export const BUSINESSES: Business[] = [
  { id: "biz-gaon", name: "가온에너지(가상)" },
  { id: "biz-narae", name: "나래솔라(가상)" },
];

const USERS: Me[] = [
  { id: "admin", name: "김관리", role: "admin", businessId: "biz-gaon" },
  { id: "operator", name: "이운영", role: "operator", businessId: "biz-gaon" },
  { id: "customer", name: "박고객", role: "customer", businessId: "biz-narae" },
];

export const UNREAD_ALARMS: Record<string, UnreadAlarmCount> = {
  "biz-gaon": { total: 3, critical: 1, warning: 1, info: 1 },
  "biz-narae": { total: 1, critical: 0, warning: 1, info: 0 },
};

/*
 * 로그인(3단계) 전까지 현재 사용자는 localStorage "mock:user"(admin|operator|customer)로 고른다.
 * 관리자가 고른 사업자는 "mock:admin-business"에 남겨 다음 접속 때도 유지한다(서버 저장 흉내).
 */
const USER_KEY = "mock:user";
const ADMIN_BUSINESS_KEY = "mock:admin-business";

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없으면 메모리에만 둔다.
  }
}

let users: Me[] = [];
let currentUserId = "admin";

export function resetDb() {
  users = USERS.map((u) => ({ ...u }));
  const savedBusiness = read(ADMIN_BUSINESS_KEY);
  const admin = users.find((u) => u.role === "admin");
  if (
    admin &&
    savedBusiness &&
    BUSINESSES.some((b) => b.id === savedBusiness)
  ) {
    admin.businessId = savedBusiness;
  }
  const savedUser = read(USER_KEY);
  currentUserId = users.some((u) => u.id === savedUser) ? savedUser! : "admin";
}
resetDb();

export const db = {
  currentUser(): Me {
    return users.find((u) => u.id === currentUserId)!;
  },
  /** 테스트에서 사용자를 바꿀 때 쓴다. */
  setCurrentUser(id: Me["id"]) {
    currentUserId = id;
  },
  setBusiness(businessId: string): Me {
    const me = this.currentUser();
    me.businessId = businessId;
    if (me.role === "admin") write(ADMIN_BUSINESS_KEY, businessId);
    return me;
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
