import type { Role } from "@/api/types";

export type MenuItem = {
  href: string;
  label: string;
  /** 볼 수 있는 권한 */
  roles: readonly Role[];
};

const ALL: readonly Role[] = ["admin", "operator", "customer"];
const STAFF: readonly Role[] = ["admin", "operator"];
const ADMIN: readonly Role[] = ["admin"];

/** 주 메뉴. 순서와 권한은 목업(docs/design)과 기능 정의서 권한 표를 따른다. */
export const MENU: readonly MenuItem[] = [
  { href: "/dashboard", label: "통합 대시보드", roles: ALL },
  { href: "/realtime", label: "실시간 모니터링", roles: ALL },
  { href: "/plants", label: "발전소 모니터링", roles: ALL },
  { href: "/mlpe", label: "MLPE 정보", roles: ALL },
  { href: "/control", label: "발전소 제어", roles: STAFF },
  { href: "/iv-scan", label: "IV 스캔·기동정지", roles: STAFF },
  { href: "/history", label: "알람/제어 이력", roles: ALL },
  { href: "/points", label: "설비 포인트", roles: STAFF },
  { href: "/rtu", label: "RTU 통신 이력", roles: STAFF },
  // 목록·상세는 모두(볼 수 있는 발전소만), 편집·설비·MLPE 구성은 관리자만 (PLNT, DEV, EDIT-002)
  { href: "/admin/plants", label: "발전소 관리", roles: ALL },
  { href: "/system", label: "시스템 관리", roles: ADMIN },
  { href: "/mypage", label: "마이페이지", roles: ALL },
];

export const HOME_PATH = "/dashboard";

/** 권한에 맞는 메뉴. 권한을 아직 모르면 모든 권한이 볼 수 있는 메뉴만 돌려준다. */
export function visibleMenu(role: Role | undefined): MenuItem[] {
  return MENU.filter((item) =>
    role ? item.roles.includes(role) : item.roles === ALL,
  );
}

export function isActive(item: MenuItem, pathname: string): boolean {
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function findMenu(pathname: string): MenuItem | undefined {
  return MENU.find((item) => isActive(item, pathname));
}
