import { describe, expect, it, vi } from "vitest";
import { getAccessToken } from "@/api/token";
import { loginAs } from "@/test/auth";

/** 권한 점검용 요청 목록. 관리자 사업자(biz-gaon)의 발전소와 다른 사업자(biz-narae)의 발전소를 섞는다. */
/**
 * allow: 관리자·운영자·고객 순서로 Y(허용), N(403).
 * 허용은 403·401이 아니면 된다(입력 오류 400은 권한을 통과한 것).
 * 기준: 기능 정의서 권한 표. 운영자는 담당 발전소, 고객은 본인 발전소(알람 이력만, 제어 이력 없음).
 */
type Case = {
  name: string;
  allow: string;
  method: "GET" | "POST" | "PUT";
  path: string;
  body?: unknown;
};

const G = "biz-gaon";
const N = "biz-narae";
const D = "from=2026-12-03&to=2026-12-03";
const control = (plantId: string) => ({
  inverterId: `${plantId}-inv1`,
  item: "active_power",
  setting: null,
});

const CASES: Case[] = [
  // 모니터링·통계·MLPE
  {
    name: "대시보드 가온",
    allow: "YYN",
    method: "GET",
    path: `/api/dashboard/plants?businessId=${G}`,
  },
  {
    name: "대시보드 나래",
    allow: "YNY",
    method: "GET",
    path: `/api/dashboard/plants?businessId=${N}`,
  },
  {
    name: "실시간 햇살1(운영자 담당)",
    allow: "YYN",
    method: "GET",
    path: "/api/plants/p-haessal1/realtime",
  },
  {
    name: "실시간 새벽(운영자 담당 밖)",
    allow: "YNN",
    method: "GET",
    path: "/api/plants/p-saebyeok/realtime",
  },
  {
    name: "실시간 나래1(고객)",
    allow: "YNY",
    method: "GET",
    path: "/api/plants/p-narae1/realtime",
  },
  {
    name: "기간 이력 햇살1",
    allow: "YYN",
    method: "GET",
    path: "/api/plants/p-haessal1/history?unit=day&key=2026-12-02",
  },
  {
    name: "기간 이력 나래1",
    allow: "YNY",
    method: "GET",
    path: "/api/plants/p-narae1/history?unit=day&key=2026-12-02",
  },
  {
    name: "MLPE 햇살2",
    allow: "YYN",
    method: "GET",
    path: "/api/mlpe/plants/p-haessal2/layout",
  },
  {
    name: "MLPE 강변",
    allow: "YNY",
    method: "GET",
    path: "/api/mlpe/plants/p-gangbyeon/layout",
  },
  // 알람·이력
  {
    name: "알람 목록 가온",
    allow: "YYN",
    method: "GET",
    path: `/api/alarms?businessId=${G}&${D}`,
  },
  {
    name: "알람 목록 나래",
    allow: "YNY",
    method: "GET",
    path: `/api/alarms?businessId=${N}&${D}`,
  },
  {
    name: "제어 이력 가온",
    allow: "YYN",
    method: "GET",
    path: `/api/controls?businessId=${G}&${D}`,
  },
  {
    name: "제어 이력 나래",
    allow: "YNN",
    method: "GET",
    path: `/api/controls?businessId=${N}&${D}`,
  },
  {
    name: "알람 확인",
    allow: "YYN",
    method: "POST",
    path: "/api/alarms/{alarm}/ack",
    body: { memo: "" },
  },
  // 제어·IV 스캔
  {
    name: "제어 화면 햇살1",
    allow: "YYN",
    method: "GET",
    path: "/api/plants/p-haessal1/control",
  },
  {
    name: "제어 화면 나래1",
    allow: "YNN",
    method: "GET",
    path: "/api/plants/p-narae1/control",
  },
  {
    name: "제어 요청 햇살1",
    allow: "YYN",
    method: "POST",
    path: "/api/controls",
    body: control("p-haessal1"),
  },
  {
    name: "제어 요청 나래1",
    allow: "YNN",
    method: "POST",
    path: "/api/controls",
    body: control("p-narae1"),
  },
  {
    name: "스트링 햇살1",
    allow: "YYN",
    method: "GET",
    path: "/api/inverters/p-haessal1-inv1/strings",
  },
  {
    name: "스트링 나래1",
    allow: "YNN",
    method: "GET",
    path: "/api/inverters/p-narae1-inv1/strings",
  },
  {
    name: "IV 스캔 나래1",
    allow: "YNN",
    method: "POST",
    path: "/api/iv-scans",
    body: { inverterId: "p-narae1-inv1" },
  },
  // RTU·포인트
  {
    name: "포인트 햇살1",
    allow: "YYN",
    method: "GET",
    path: "/api/points?plantId=p-haessal1",
  },
  {
    name: "포인트 나래1",
    allow: "YNN",
    method: "GET",
    path: "/api/points?plantId=p-narae1",
  },
  {
    name: "RTU 목록 나래",
    allow: "YNN",
    method: "GET",
    path: `/api/rtus?businessId=${N}`,
  },
  {
    name: "RTU 로그 나래1",
    allow: "YNN",
    method: "GET",
    path: `/api/rtus/rtu-p-narae1/logs?${D}`,
  },
  // 발전소 편집·설비·MLPE 구성
  {
    name: "발전소 정보 목록 나래",
    allow: "YNY",
    method: "GET",
    path: `/api/plant-profiles?businessId=${N}`,
  },
  {
    name: "발전소 정보 나래1",
    allow: "YNY",
    method: "GET",
    path: "/api/plant-profiles/p-narae1",
  },
  {
    name: "발전소 정보 수정 나래1",
    allow: "YNN",
    method: "PUT",
    path: "/api/plant-profiles/p-narae1",
    body: {},
  },
  {
    name: "발전소 등록 나래",
    allow: "YNN",
    method: "POST",
    path: `/api/plant-profiles?businessId=${N}`,
    body: {},
  },
  {
    name: "설비 목록 나래1",
    allow: "YNN",
    method: "GET",
    path: "/api/devices?plantId=p-narae1",
  },
  {
    name: "설비 등록",
    allow: "YNN",
    method: "POST",
    path: "/api/devices",
    body: {},
  },
  {
    name: "MLPE 구성 강변",
    allow: "YNN",
    method: "GET",
    path: "/api/mlpe/plants/p-gangbyeon/config",
  },
  {
    name: "MLPE 구성 저장 강변",
    allow: "YNN",
    method: "PUT",
    path: "/api/mlpe/plants/p-gangbyeon/config",
    body: {},
  },
  // 시뮬레이터·사업자
  {
    name: "시뮬레이터 상태 나래",
    allow: "YNN",
    method: "GET",
    path: `/api/simulator?businessId=${N}`,
  },
  {
    name: "시뮬레이터 정지 나래1",
    allow: "YNN",
    method: "POST",
    path: "/api/simulator/plants/p-narae1/stop",
  },
  {
    name: "주입 나래1",
    allow: "YNN",
    method: "POST",
    path: "/api/simulator/injections",
    body: { plantId: "p-narae1" },
  },
  { name: "사업자 목록", allow: "YYY", method: "GET", path: "/api/businesses" },
  {
    name: "사업자 전환 나래",
    allow: "YNN",
    method: "PUT",
    path: "/api/me/business",
    body: { businessId: N },
  },
  { name: "마이페이지", allow: "YYY", method: "GET", path: "/api/me/profile" },
];

const ROLES = ["admin", "operator", "customer"] as const;
const call = (method: string, path: string, body?: unknown) =>
  fetch(new URL(path, location.origin), {
    method,
    headers: {
      Authorization: `Bearer ${getAccessToken()}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** 그 권한으로 볼 수 있는 확인 전 알람 하나 */
async function unackedAlarm(role: (typeof ROLES)[number]) {
  const biz = role === "customer" ? N : G;
  const r = await call(
    "GET",
    `/api/alarms?businessId=${biz}&from=2026-12-01&to=2026-12-03`,
  );
  return (
    (await r.json()).items as { id: string; acknowledged: boolean }[]
  ).find((a) => !a.acknowledged)!.id;
}

describe("권한 판정표 (AUTH-002, 기능 정의서 권한 표)", () => {
  it.each(CASES)("$name: $allow", async (c) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
    const got: string[] = [];
    for (const role of ROLES) {
      loginAs(role);
      const path = c.path.replace(
        "{alarm}",
        c.path.includes("{alarm}") ? await unackedAlarm(role) : "",
      );
      const r = await call(c.method, path, c.body);
      expect(r.status, `${role} ${c.name}`).not.toBe(401);
      got.push(r.status === 403 ? "N" : "Y");
    }
    vi.useRealTimers();
    expect(got.join("")).toBe(c.allow);
  });
});
