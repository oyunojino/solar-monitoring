import type {
  AlarmListQuery,
  ControlListQuery,
  ControlRecord,
  ControlRequest,
  ControlRequestBody,
  InverterStrings,
  IvScan,
  MlpePlant,
  PlantPoints,
  PointQuery,
  Rtu,
  RtuLog,
  RtuLogQuery,
  Page,
  PlantControl,
  Alarm,
  Business,
  BusinessDetail,
  Me,
  MyProfile,
  PlantListItem,
  PlantRealtime,
  PeriodUnit,
  PlantSnapshot,
  UnreadAlarmCount,
} from "@/api/types";

/** 가상 데이터. 실제 회사, 고객, 설비와 관계없다. */
export const BUSINESSES: Business[] = [
  { id: "biz-gaon", name: "가온에너지(가상)" },
  { id: "biz-narae", name: "나래솔라(가상)" },
];

/** 사업자 상세 (MY-003). 모두 가상 값이다. */
const BUSINESS_DETAILS: Record<string, Omit<BusinessDetail, "id" | "name">> = {
  "biz-gaon": {
    kind: "법인",
    category: "발전사업자",
    registrationNo: "000-00-00001",
    representative: "가온대표(가상)",
    phone: "000-000-0001",
    address: "전남 해남군 (가상 주소)",
    email: "info@gaon.example.com",
  },
  "biz-narae": {
    kind: "개인",
    category: "발전사업자",
    registrationNo: "000-00-00002",
    representative: "나래대표(가상)",
    phone: "000-000-0002",
    address: "전남 영암군 (가상 주소)",
    email: "info@narae.example.com",
  },
};

/** 체험 계정. 공개 포트폴리오용이라 비밀번호도 공개한다. */
export { DEMO_PASSWORD } from "@/features/auth/demo-accounts";
import { DEMO_PASSWORD } from "@/features/auth/demo-accounts";
import { type HistoryResult, plantHistory } from "./history";
import { readStore, writeStore } from "./storage";
import { type DateRange, parseDateRange } from "@/domain/monitoring/period";
import { buildAlarms, saveAck } from "./alarms";
import {
  buildControls,
  controlRequest,
  createControlRequest,
  pendingRequest,
  REQUESTERS,
} from "./controls";
import { createIvScan, inverterStrings, ivScan, pendingScan } from "./ivscans";
import { PLANTS, plantControl, plantPoints, simulatePlant } from "./plants";
import { rtuLogs, rtuOf, rtuSeed } from "./rtus";
import { isMlpePlant, mlpePlant } from "./mlpe";
import { matchesPoint } from "@/domain/equipment/points";
import { clampLogRange } from "@/domain/equipment/rtu";
import { actionBlockReasons, scanConditions } from "@/domain/control/ivscan";
import { type ControlInput, validateControl } from "@/domain/control/rules";

type Account = Me & {
  loginId: string;
  password: string;
  /** 가상 연락처 (MY-002) */
  phone: string;
  email: string;
  /** 운영자: 담당 발전소, 고객: 본인 발전소. 관리자는 사업자 전체라 없음 (AUTH-002) */
  plantIds?: string[];
};

const ACCOUNTS: Account[] = [
  {
    id: "u-admin",
    loginId: "admin",
    password: DEMO_PASSWORD,
    phone: "010-0000-0001",
    email: "admin@example.com",
    name: "김관리",
    role: "admin",
    businessId: "biz-gaon",
  },
  {
    id: "u-operator",
    loginId: "operator",
    password: DEMO_PASSWORD,
    phone: "010-0000-0002",
    email: "operator@example.com",
    name: "이운영",
    role: "operator",
    businessId: "biz-gaon",
    plantIds: ["p-haessal1", "p-haessal2", "p-deulnyeok", "p-baramgol"],
  },
  {
    id: "u-customer",
    loginId: "customer",
    password: DEMO_PASSWORD,
    phone: "010-0000-0003",
    email: "customer@example.com",
    name: "박고객",
    role: "customer",
    businessId: "biz-narae",
    plantIds: ["p-narae1", "p-gangbyeon"],
  },
];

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

const read = readStore;
const write = writeStore;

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

export type ListError = "forbidden" | "invalid" | "too_long";

/** 조치 내용 최대 글자 수 (ALM-002, 자체 설정 값) */
export const ALARM_MEMO_MAX = 500;
const PAGE_SIZE = 20;

function paginate<T>(items: T[], page = 1): Page<T> {
  const p = Math.max(1, Math.floor(page) || 1);
  return {
    items: items.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE),
    page: p,
    size: PAGE_SIZE,
    total: items.length,
  };
}

const plantBusiness = (plantId: string) =>
  PLANTS.find((p) => p.id === plantId)!.businessId;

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

  /** 마이페이지 (MY-002, 003): 내 정보와 조회 기준 사업자 상세 */
  myProfile(me: Me): MyProfile | "forbidden" {
    const account = accounts.find((a) => a.id === me.id);
    const business = BUSINESSES.find((b) => b.id === me.businessId);
    if (!account || !business || !this.canAccessBusiness(me, business.id))
      return "forbidden";
    return {
      account: {
        loginId: account.loginId,
        name: account.name,
        role: account.role,
        phone: account.phone,
        email: account.email,
        businessName: business.name,
      },
      business: { ...business, ...BUSINESS_DETAILS[business.id] },
    };
  },

  canAccessBusiness(me: Me, businessId: string): boolean {
    return this.businessesFor(me).some((b) => b.id === businessId);
  },

  /**
   * 사업자 안에서 계정이 볼 수 있는 발전소 ID (AUTH-002).
   * 관리자: 전체, 운영자: 담당, 고객: 본인. 사업자에 접근할 수 없으면 null.
   */
  visiblePlantIds(me: Me, businessId: string): Set<string> | null {
    if (!this.canAccessBusiness(me, businessId)) return null;
    const account = accounts.find((a) => a.id === me.id);
    const inBusiness = PLANTS.filter((p) => p.businessId === businessId).map(
      (p) => p.id,
    );
    const allowed = account?.plantIds;
    return new Set(
      allowed ? inBusiness.filter((id) => allowed.includes(id)) : inBusiness,
    );
  },

  /** 계정이 볼 수 있는 알람(해제된 것 포함) */
  alarmsFor(me: Me, businessId: string, now = new Date()): Alarm[] | null {
    const ids = this.visiblePlantIds(me, businessId);
    return ids && buildAlarms(now).filter((a) => ids.has(a.plantId));
  },

  plantSnapshots(
    me: Me,
    businessId: string,
    now = new Date(),
  ): PlantSnapshot[] | null {
    const ids = this.visiblePlantIds(me, businessId);
    if (!ids) return null;
    const alarms = buildAlarms(now);
    return PLANTS.filter((p) => ids.has(p.id)).map(
      (p) => simulatePlant(p, alarms, now, { withCumulative: false }).snapshot,
    );
  },

  /** 발전소 선택 목록 (MON-004): 발전소 이름순 */
  plantList(me: Me, businessId: string): PlantListItem[] | null {
    const ids = this.visiblePlantIds(me, businessId);
    if (!ids) return null;
    return PLANTS.filter((p) => ids.has(p.id))
      .map(({ id, name, capacityKw, installedOn }) => ({
        id,
        name,
        capacityKw,
        installedOn,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  },

  /** 발전소 실시간 현황. 볼 수 없는 발전소면 "forbidden", 없으면 "not_found" */
  plantRealtime(
    me: Me,
    plantId: string,
    now = new Date(),
  ): PlantRealtime | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => p.id === plantId);
    if (!seed) return "not_found";
    if (!this.visiblePlantIds(me, seed.businessId)?.has(plantId))
      return "forbidden";
    return simulatePlant(seed, buildAlarms(now), now).realtime;
  },

  /** 발전소 기간 조회. 볼 수 없는 발전소면 "forbidden", 없으면 "not_found" */
  plantHistory(
    me: Me,
    plantId: string,
    unit: PeriodUnit,
    key: string,
    now = new Date(),
  ): HistoryResult | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => p.id === plantId);
    if (!seed) return "not_found";
    if (!this.visiblePlantIds(me, seed.businessId)?.has(plantId))
      return "forbidden";
    return plantHistory(seed, unit, key, now);
  },

  /** 알람 이력 (HIS-001): 기간·발전소·유형·등급·확인 여부, 발생 시각 최신순, 20건씩 */
  alarmPage(
    me: Me,
    query: AlarmListQuery,
    now = new Date(),
  ): Page<Alarm> | ListError {
    const scope = this.listScope(me, query);
    if (typeof scope === "string") return scope;
    const items = buildAlarms(now).filter((a) => {
      const at = new Date(a.occurredAt);
      return (
        scope.plantIds.has(a.plantId) &&
        at >= scope.range.from &&
        at < scope.range.to &&
        (!query.type || a.type === query.type) &&
        (!query.level || a.level === query.level) &&
        (!query.ack || a.acknowledged === (query.ack === "acked"))
      );
    });
    return paginate(items, query.page);
  },

  /** 알람 확인·조치 (ALM-002). 관리자·운영자만, 조치 내용 1~500자 */
  acknowledgeAlarm(
    me: Me,
    alarmId: string,
    memo: string,
    now = new Date(),
  ): Alarm | "forbidden" | "not_found" | "already" | "invalid_memo" {
    if (me.role === "customer") return "forbidden";
    const alarm = buildAlarms(now).find((a) => a.id === alarmId);
    if (!alarm) return "not_found";
    if (
      !this.visiblePlantIds(me, plantBusiness(alarm.plantId))?.has(
        alarm.plantId,
      )
    ) {
      return "forbidden";
    }
    if (alarm.acknowledged) return "already";
    const text = memo.trim();
    if (!text || text.length > ALARM_MEMO_MAX) return "invalid_memo";
    const ack = { by: me.name, at: now.toISOString(), memo: text };
    saveAck(alarm.id, ack);
    return { ...alarm, acknowledged: true, ack };
  },

  /** 제어 이력 (HIS-001): 관리자·운영자만. 요청 시각 최신순, 20건씩 */
  controlPage(
    me: Me,
    query: ControlListQuery,
    now = new Date(),
  ): Page<ControlRecord> | ListError {
    if (me.role === "customer") return "forbidden";
    const scope = this.listScope(me, query);
    if (typeof scope === "string") return scope;
    const items = buildControls(now).filter((c) => {
      const at = new Date(c.requestedAt);
      return (
        scope.plantIds.has(c.plantId) &&
        at >= scope.range.from &&
        at < scope.range.to &&
        (!query.inverterId || c.inverterId === query.inverterId) &&
        (!query.requesterId || c.requester.id === query.requesterId) &&
        (!query.result || c.result === query.result)
      );
    });
    return paginate(items, query.page);
  },

  /** MLPE 발전소 목록: 사업자의 볼 수 있는 발전소 중 MLPE가 있는 것, 이름순 */
  mlpePlants(me: Me, businessId: string): MlpePlant[] | null {
    const ids = this.visiblePlantIds(me, businessId);
    if (!ids) return null;
    return [...ids]
      .map((id) => mlpePlant(id))
      .filter((p): p is MlpePlant => p !== null)
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  },

  /** MLPE 발전소 접근 확인 */
  mlpeAccess(me: Me, plantId: string): "ok" | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => p.id === plantId);
    if (!seed || !isMlpePlant(plantId)) return "not_found";
    return this.visiblePlantIds(me, seed.businessId)?.has(plantId)
      ? "ok"
      : "forbidden";
  },

  /** 설비 포인트 (PNT-001). 관리자·운영자만 */
  plantPoints(
    me: Me,
    query: PointQuery,
    now = new Date(),
  ): PlantPoints | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => p.id === query.plantId);
    if (!seed) return "not_found";
    if (
      me.role === "customer" ||
      !this.visiblePlantIds(me, seed.businessId)?.has(seed.id)
    ) {
      return "forbidden";
    }
    const all = plantPoints(seed, buildAlarms(now), now);
    const filter = {
      deviceId: query.deviceId ?? "",
      status: query.status ?? "",
      q: query.q ?? "",
    } as const;
    return {
      ...all,
      points: all.points.filter((p) => matchesPoint(p, filter)),
    };
  },

  /** RTU 목록 (RTU-001). 사업자의 볼 수 있는 발전소 RTU, 이름순 */
  rtuList(me: Me, businessId: string, now = new Date()): Rtu[] | "forbidden" {
    const ids =
      me.role === "customer" ? null : this.visiblePlantIds(me, businessId);
    if (!ids) return "forbidden";
    return PLANTS.filter((p) => ids.has(p.id))
      .map((p) => rtuOf(p, now))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  /** RTU 통신 로그 (RTU-002). 기간은 보관 90일 안으로 맞추고 최신순 20건씩 */
  rtuLogs(
    me: Me,
    rtuId: string,
    query: RtuLogQuery,
    now = new Date(),
  ): (Page<RtuLog> & { from: string; to: string }) | "forbidden" | "not_found" {
    const seed = rtuSeed(rtuId);
    if (!seed) return "not_found";
    if (
      me.role === "customer" ||
      !this.visiblePlantIds(me, seed.businessId)?.has(seed.id)
    ) {
      return "forbidden";
    }
    const range = clampLogRange(query.from, query.to, now);
    const logs = rtuLogs(seed, range.from, range.to, now).filter(
      (l) => !query.result || l.result === query.result,
    );
    return { ...paginate(logs, query.page), ...range };
  },

  /** 발전소 제어 화면 (CTL-003 ~ 007). 관리자·운영자만 */
  plantControl(
    me: Me,
    plantId: string,
    now = new Date(),
  ): PlantControl | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => p.id === plantId);
    if (!seed) return "not_found";
    if (
      me.role === "customer" ||
      !this.visiblePlantIds(me, seed.businessId)?.has(plantId)
    )
      return "forbidden";
    const control = plantControl(seed, buildAlarms(now), now);
    return {
      ...control,
      inverters: control.inverters.map((inv) => ({
        ...inv,
        pending: pendingRequest(inv.id, now),
        pendingScan: pendingScan(inv.id, now),
      })),
    };
  },

  /**
   * 인버터 제어 요청 (CTL-006).
   * 통신 비정상이면 "old", 처리 중 요청이 있으면 "pending", 설정이 범위 밖이면 "invalid"
   */
  requestControl(
    me: Me,
    body: ControlRequestBody,
    now = new Date(),
  ):
    | ControlRequest
    | "forbidden"
    | "not_found"
    | "old"
    | "pending"
    | "invalid"
    | "state" {
    const target = this.controlTarget(me, body.inverterId, now);
    if (typeof target === "string") return target;
    const { seed, inverter } = target;
    if (inverter.commStatus !== "normal") return "old";
    if (pendingRequest(inverter.id, now) || pendingScan(inverter.id, now))
      return "pending";
    if (body.item === "inverter_start" || body.item === "inverter_stop") {
      if (body.setting !== null) return "invalid";
      // 운전 중이면 정지만, 정지 중이면 기동만 (IVS-005)
      if ((body.item === "inverter_start") !== inverter.stopped) return "state";
    } else {
      const input = toControlInput(body);
      if (!input || !validateControl(input, inverter.activeKw).ok)
        return "invalid";
    }
    return createControlRequest(
      {
        plantId: seed.id,
        plantName: seed.name,
        inverterId: inverter.id,
        inverterName: inverter.name,
        item: body.item,
        setting: body.setting,
        requester: { id: me.id, name: me.name },
      },
      now,
    );
  },

  /** 제어 대상 인버터(현재 상태 포함). 권한·존재 확인 */
  controlTarget(me: Me, inverterId: string | undefined, now: Date) {
    const seed = PLANTS.find((p) => inverterId?.startsWith(`${p.id}-inv`));
    if (!seed) return "not_found" as const;
    if (
      me.role === "customer" ||
      !this.visiblePlantIds(me, seed.businessId)?.has(seed.id)
    ) {
      return "forbidden" as const;
    }
    const control = plantControl(seed, buildAlarms(now), now);
    const inverter = control.inverters.find((i) => i.id === inverterId);
    if (!inverter) return "not_found" as const;
    return { seed, control, inverter };
  },

  /** IV 스캔 요청 (IVS-006). 조건을 충족하지 않으면 "conditions" */
  requestIvScan(
    me: Me,
    inverterId: string,
    now = new Date(),
  ): IvScan | "forbidden" | "not_found" | "old" | "pending" | "conditions" {
    const target = this.controlTarget(me, inverterId, now);
    if (typeof target === "string") return target;
    const { seed, control, inverter } = target;
    const commOk = inverter.commStatus === "normal";
    if (!commOk) return "old";
    if (pendingRequest(inverter.id, now) || pendingScan(inverter.id, now))
      return "pending";
    const reasons = actionBlockReasons({
      commOk,
      stopped: inverter.stopped,
      busy: false,
      conditions: scanConditions({
        commOk,
        dcCurrentA: inverter.dcCurrentA,
        irradianceWm2: control.irradianceWm2,
      }),
    });
    if (reasons.scan) return "conditions";
    return createIvScan(
      {
        plantId: seed.id,
        plantName: seed.name,
        inverterId: inverter.id,
        inverterName: inverter.name,
        requester: { id: me.id, name: me.name },
      },
      now,
    );
  },

  /** IV 스캔 진행 상태. 요청한 사람만 */
  ivScan(me: Me, id: string, now = new Date()): IvScan | "not_found" {
    const s = ivScan(id, now);
    if (!s || s.requesterId !== me.id) return "not_found";
    const scan: IvScan & { requesterId?: string } = { ...s };
    delete scan.requesterId;
    return scan;
  },

  /** 스트링 정보와 마지막 스캔 IV 포인트 (IVS-007, 008) */
  inverterStrings(
    me: Me,
    inverterId: string,
    now = new Date(),
  ): InverterStrings | "forbidden" | "not_found" {
    const seed = PLANTS.find((p) => inverterId.startsWith(`${p.id}-inv`));
    if (!seed) return "not_found";
    if (
      me.role === "customer" ||
      !this.visiblePlantIds(me, seed.businessId)?.has(seed.id)
    )
      return "forbidden";
    return inverterStrings(inverterId, now) ?? "not_found";
  },

  /** 제어 요청 진행 상태. 요청한 사람만 */
  controlRequest(
    me: Me,
    id: string,
    now = new Date(),
  ): ControlRequest | "not_found" {
    const r = controlRequest(id, now);
    if (!r || r.requesterId !== me.id) return "not_found";
    const request: ControlRequest & { requesterId?: string } = { ...r };
    delete request.requesterId;
    return request;
  },

  /** 제어 요청자 목록(조회 조건용) */
  controlRequesters(me: Me): { id: string; name: string }[] | "forbidden" {
    return me.role === "customer" ? "forbidden" : REQUESTERS;
  },

  /** 이력 조회 공통: 기간 확인, 볼 수 있는 발전소(선택 발전소면 그것만) */
  listScope(
    me: Me,
    query: { businessId: string; from: string; to: string; plantId?: string },
  ): { range: DateRange; plantIds: Set<string> } | ListError {
    const visible = this.visiblePlantIds(me, query.businessId);
    if (!visible) return "forbidden";
    if (query.plantId && !visible.has(query.plantId)) return "forbidden";
    const range = parseDateRange(query.from, query.to);
    if (typeof range === "string") return range;
    return {
      range,
      plantIds: query.plantId ? new Set([query.plantId]) : visible,
    };
  },

  unreadAlarmCount(me: Me, businessId: string): UnreadAlarmCount | null {
    const alarms = this.alarmsFor(me, businessId);
    if (!alarms) return null;
    const unread = alarms.filter((a) => !a.acknowledged);
    return {
      total: unread.length,
      critical: unread.filter((a) => a.level === "critical").length,
      warning: unread.filter((a) => a.level === "warning").length,
      info: unread.filter((a) => a.level === "info").length,
    };
  },
};

/** 요청 본문을 화면 입력과 같은 형태로 바꿔 같은 규칙으로 검사한다. */
function toControlInput({
  item,
  setting,
}: ControlRequestBody): ControlInput | null {
  if (!setting) return null;
  if (item === "active_power") {
    if (setting.kind === "mppt") return { item, mode: "mppt" };
    if (setting.kind === "percent")
      return { item, mode: "value", percent: String(setting.value) };
  }
  if (item === "reactive_power" && setting.kind === "kvar")
    return { item, kvar: String(setting.value) };
  if (item === "power_factor" && setting.kind === "power_factor") {
    return { item, direction: setting.mode, value: String(setting.value) };
  }
  return null;
}
