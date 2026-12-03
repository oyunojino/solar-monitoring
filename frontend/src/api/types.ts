/**
 * API 응답 타입. 백엔드(Spring Boot) API와 테이블 설계의 기준으로 쓴다.
 */

export type Role = "admin" | "operator" | "customer";

/** 로그인한 사용자 */
export type Me = {
  id: string;
  name: string;
  role: Role;
  /**
   * 조회 기준 사업자.
   * 관리자: 마지막으로 선택한 사업자. 운영자·고객: 소속 사업자(바꿀 수 없음).
   */
  businessId: string;
};

export type Business = {
  id: string;
  name: string;
};

export type UnreadAlarmCount = {
  total: number;
  critical: number;
  warning: number;
  info: number;
};

export type ApiErrorBody = {
  code: string;
  message: string;
};

export type LoginRequest = {
  loginId: string;
  password: string;
};

/** 로그인·갱신 응답. 리프레시 토큰은 HttpOnly 쿠키로 오므로 본문에 없다. */
export type TokenResponse = {
  accessToken: string;
  /** 액세스 토큰 유효 시간(초) */
  expiresIn: number;
};

export type LoginResponse = TokenResponse & {
  user: Me;
};

/* ---------- 알람 ---------- */

/** 알람 유형 (ALM-004) */
export type AlarmType =
  "comm_loss" | "grid_fault" | "inverter_fault" | "low_generation";

/** 알람 등급 (ALM-004) */
export type AlarmLevel = "critical" | "warning" | "info";

export type Alarm = {
  id: string;
  plantId: string;
  plantName: string;
  type: AlarmType;
  level: AlarmLevel;
  /** 예: "INV-03 통신 두절" */
  message: string;
  /** ISO 8601 */
  occurredAt: string;
  /** 담당자 확인 여부 (ALM-002) */
  acknowledged: boolean;
  /** 해제 시각. 해제 전이면 null (ALM-004: 정상 상태 10분 유지 시 해제) */
  resolvedAt: string | null;
};

/* ---------- 발전소 ---------- */

/** 발전소 통신 상태 (MON-007). 판정은 서버가 한다. */
export type CommStatus = "normal" | "abnormal";

/** 대시보드용 발전소 현황. 값은 반올림 전 원값이다. */
export type PlantSnapshot = {
  id: string;
  name: string;
  /** 시도 + 시군구. 예: "전남 해남군" */
  region: string;
  latitude: number;
  longitude: number;
  capacityKw: number;
  /** 통신 비정상이면 null */
  currentOutputKw: number | null;
  /** 당일 00:00부터 조회 시점까지. 통신 비정상이면 null */
  todayEnergyKwh: number | null;
  commStatus: CommStatus;
  /** 해제되지 않은 알람의 등급 목록 */
  activeAlarmLevels: AlarmLevel[];
};

export type DashboardPlantsResponse = {
  /** 계측 기준 시각 (ISO 8601) */
  measuredAt: string;
  plants: PlantSnapshot[];
};
