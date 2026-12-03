import type {
  GridStatus,
  InverterStatus,
  OperationStatus,
  VoltageType,
} from "@/domain/monitoring/rules";

export type { GridStatus, InverterStatus, OperationStatus, VoltageType };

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
  /** 인버터 알람이면 인버터 이름(예: "INV-03"), 발전소 단위 알람이면 null */
  inverterName: string | null;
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

/* ---------- 실시간 모니터링 ---------- */

/** 발전소 선택 목록 항목 */
export type PlantListItem = {
  id: string;
  name: string;
  capacityKw: number;
};

/** 날씨(MON-005). 실제 값은 백엔드가 기상청 Open API에서 받아 준다. */
export type Weather = {
  /** 예: "맑음", "구름많음", "흐림", "비" */
  condition: string;
  temperatureC: number;
  /** 강수확률(%) */
  precipitationProbability: number;
};

export type InverterRealtime = {
  id: string;
  /** 예: "INV-01" */
  name: string;
  status: InverterStatus;
  commStatus: CommStatus;
  /** 통신 비정상이면 아래 계측값은 null */
  outputKw: number | null;
  /** R, S, T 평균 */
  voltageV: number | null;
  /** R, S, T 평균 */
  currentA: number | null;
  temperatureC: number | null;
  /** 당일 최대출력과 처음 발생 시각 (MON-016) */
  todayMaxOutput: { kw: number; at: string | null } | null;
  /** 설치 이후 누적발전량 (MON-017) */
  cumulativeEnergyKwh: number | null;
  lastReceivedAt: string | null;
};

/** 발전소 실시간 현황. 값은 반올림 전 원값이고, 표시 형식은 화면이 정한다. */
export type PlantRealtime = {
  plant: {
    id: string;
    name: string;
    /** 시도 + 시군구 */
    region: string;
    capacityKw: number;
    voltageType: VoltageType;
  };
  weather: Weather | null;
  /** 마지막 수신 시각 */
  updatedAt: string | null;
  /** 계통 상태 (MON-006). 통신 비정상이면 status는 null */
  grid: { status: GridStatus | null; voltageV: number | null };
  /** 통신 상태 (MON-007) */
  comm: { status: CommStatus };
  /** 운영 상태 (MON-008). DC 전류는 통신 정상 인버터의 합 */
  operation: { status: OperationStatus; dcCurrentA: number | null };
  currentOutputKw: number;
  /** 당일 발전량 (MON-010) */
  todayEnergyKwh: number;
  /** 당일 최대출력 (MON-009) */
  maxOutput: { kw: number; at: string | null };
  /** 이용률 (MON-014) */
  utilizationPercent: number;
  /** 발전시간(시간) (MON-011) */
  generationHours: number;
  /** 전압 (MON-012). 통신 비정상이면 null */
  voltageV: number | null;
  /** 전류 (MON-013). 통신 비정상이면 null */
  currentA: number | null;
  /** 경사면 일사량 (MON-003). 통신 비정상이면 null */
  irradianceWm2: number | null;
  /** 0~23시 구간 발전량 (MON-015) */
  hourlyEnergyKwh: number[];
  inverters: InverterRealtime[];
};
