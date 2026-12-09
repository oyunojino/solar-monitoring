import type {
  GridStatus,
  InverterStatus,
  OperationStatus,
  VoltageType,
} from "@/domain/monitoring/rules";
import type { PeriodUnit } from "@/domain/monitoring/period";
import type {
  DeviceKind,
  PointKey,
  PointStatus,
} from "@/domain/equipment/points";
import type { RtuLogResult } from "@/domain/equipment/rtu";
import type { DeviceInput, DeviceType } from "@/domain/equipment/devices";
import type { PlantInput } from "@/domain/plant/profile";
import type {
  InjectionStatus,
  InjectionTarget,
  InjectionType,
  SimWeather,
} from "@/domain/simulator/rules";

export type { DeviceInput, DeviceType, PlantInput };

export type {
  GridStatus,
  InverterStatus,
  OperationStatus,
  PeriodUnit,
  VoltageType,
};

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

/** 사업자 상세 (MY-003) */
export type BusinessDetail = Business & {
  /** 사업자 종류: 법인, 개인 */
  kind: string;
  /** 사업자 유형: 발전사업자 등 */
  category: string;
  registrationNo: string;
  representative: string;
  phone: string;
  address: string;
  email: string;
};

/** 마이페이지 (MY-002, 003) */
export type MyProfile = {
  account: {
    loginId: string;
    name: string;
    role: Role;
    phone: string;
    email: string;
    /** 소속(조회 기준 사업자) */
    businessName: string;
  };
  business: BusinessDetail;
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
  /** 발전소 단위 알람의 내용. 예: "정전 감지", "전압 이상". 없으면 null */
  detail: string | null;
  /** ISO 8601 */
  occurredAt: string;
  /** 담당자 확인 여부 (ALM-002) */
  acknowledged: boolean;
  /** 확인 기록 (ALM-002). 미확인이면 null */
  ack: AlarmAck | null;
  /** 해제 시각. 해제 전이면 null (ALM-004: 정상 상태 10분 유지 시 해제) */
  resolvedAt: string | null;
};

/** 알람 확인·조치 기록 (ALM-002) */
export type AlarmAck = {
  /** 확인한 담당자 이름 */
  by: string;
  at: string;
  /** 조치 내용(500자 이내) */
  memo: string;
};

/** 목록 한 페이지. page는 1부터 */
export type Page<T> = {
  items: T[];
  page: number;
  size: number;
  total: number;
};

/** 알람 이력 조회 조건 (HIS-001) */
export type AlarmListQuery = {
  businessId: string;
  /** YYYY-MM-DD, 포함 */
  from: string;
  /** YYYY-MM-DD, 포함 */
  to: string;
  plantId?: string;
  type?: AlarmType;
  level?: AlarmLevel;
  ack?: "acked" | "unacked";
  page?: number;
};

/* ---------- 제어 이력 ---------- */

/** 제어 항목. 제어(8단계)와 IV 스캔·기동정지(9단계)가 기록한다. */
export type ControlItem =
  | "active_power"
  | "reactive_power"
  | "power_factor"
  | "iv_scan"
  | "inverter_start"
  | "inverter_stop";

/** 제어 결과. IV 스캔은 성공 대신 완료 */
export type ControlResult = "success" | "completed" | "failure" | "timeout";

/** 설정값. 항목에 따라 형태가 다르다. */
export type ControlSetting =
  | { kind: "percent"; value: number }
  | { kind: "kvar"; value: number }
  | { kind: "power_factor"; mode: "lagging" | "leading"; value: number }
  | { kind: "mppt" }
  | null;

export type ControlRecord = {
  id: string;
  requestedAt: string;
  requester: { id: string; name: string };
  plantId: string;
  plantName: string;
  inverterId: string;
  inverterName: string;
  item: ControlItem;
  setting: ControlSetting;
  result: ControlResult;
};

/** 제어 이력 조회 조건 (HIS-001) */
export type ControlListQuery = {
  businessId: string;
  from: string;
  to: string;
  plantId?: string;
  /** 제어·IV 스캔 화면의 선택 인버터 */
  inverterId?: string;
  requesterId?: string;
  result?: ControlResult;
  page?: number;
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
  /** 설치일(YYYY-MM-DD). 기간 조회는 이날부터 */
  installedOn: string;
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

/* ---------- 발전소 모니터링(기간 조회) ---------- */

/** 기간 막대 하나: 일간은 시, 월간은 일, 년간은 월 */
export type HistoryBucket = {
  /** 구간 시작 시각 */
  start: string;
  /** 아직 오지 않았거나 설치 전이면 null */
  energyKwh: number | null;
  inProgress: boolean;
};

export type InverterHistory = {
  id: string;
  name: string;
  /** 선택 기간 발전량 (PMON-010) */
  energyKwh: number;
  /** 선택 기간 최대출력과 발생 일시 (PMON-011) */
  maxOutput: { kw: number; at: string | null };
  /** 가동률(%) (PMON-013). 발전 가능 시간이 없으면 null */
  availabilityPercent: number | null;
};

/** 발전소 기간 조회 결과. 값은 반올림 전 원값이다. */
export type PlantHistory = {
  plant: { id: string; name: string; capacityKw: number; installedOn: string };
  unit: PeriodUnit;
  /** 일간 "2026-12-03", 월간 "2026-12", 년간 "2026" */
  key: string;
  start: string;
  /** 기간 끝(포함하지 않음) */
  end: string;
  /** 집계 끝. 진행 중이면 조회 시각 */
  until: string;
  inProgress: boolean;
  /** 총 발전량 (PMON-004) */
  totalEnergyKwh: number;
  /** 일간은 전일, 월간은 전년 동월, 년간은 전년 같은 기간 (PMON-005, 012) */
  comparison: {
    start: string;
    until: string;
    /** 비교 기간에 설치 전 날짜가 있으면 null */
    previousEnergyKwh: number | null;
    changePercent: number | null;
  };
  /** 최고 발전량: 일간은 시간대, 월간은 일, 년간은 월 (PMON-006, 008) */
  peak: { energyKwh: number; start: string | null };
  /** 일 평균 발전량 (PMON-007). 일간은 null */
  dailyAverage: { energyKwh: number | null; days: number } | null;
  /** 최대 출력과 발생 일시 (PMON-003) */
  maxOutput: { kw: number; at: string | null };
  /** 설치 이후 기간 끝(진행 중이면 조회 시각)까지 (PMON-002) */
  cumulativeEnergyKwh: number;
  series: HistoryBucket[];
  inverters: InverterHistory[];
};

/* ---------- 발전소 제어 (CTL-003 ~ 007) ---------- */

/** 제어 요청 진행: 요청 → 전송 → 성공/실패/시간초과 */
export type ControlRequestStatus =
  | "requested"
  | "sending"
  | Extract<ControlResult, "success" | "failure" | "timeout">;

export type ControlRequest = {
  id: string;
  plantId: string;
  inverterId: string;
  inverterName: string;
  /** 제어 화면은 출력 항목, 기동·정지는 inverter_start / inverter_stop(설정값 null) */
  item: Exclude<ControlItem, "iv_scan">;
  setting: ControlSetting;
  requestedAt: string;
  status: ControlRequestStatus;
  /** 결과가 나온 시각. 처리 중이면 null */
  finishedAt: string | null;
};

/** 운전 추이 한 점(5분) */
export type OperationPoint = {
  at: string;
  activeKw: number;
  reactiveKvar: number;
  /** 유효전력이 0이면 null */
  powerFactor: number | null;
};

export type InverterControlStatus = {
  id: string;
  name: string;
  commStatus: CommStatus;
  ratedKw: number;
  /** 통신 비정상이면 아래 계측값은 null */
  activeKw: number | null;
  reactiveKvar: number | null;
  powerFactor: number | null;
  lastReceivedAt: string | null;
  /** DC 전류 합(운전 중 판정, IVS-006). 통신 비정상이면 null */
  dcCurrentA: number | null;
  /** 정지 명령으로 멈춘 상태 (IVS-005) */
  stopped: boolean;
  /** 처리 중인 제어·기동정지 요청 */
  pending: ControlRequest | null;
  /** 진행 중인 IV 스캔 */
  pendingScan: IvScan | null;
  /** 최근 1시간 운전 추이 (CTL-007). 통신 비정상이면 빈 배열 */
  trend: OperationPoint[];
};

/** 발전소 제어 화면 데이터 */
export type PlantControl = {
  plant: PlantRealtime["plant"];
  weather: Weather | null;
  updatedAt: string | null;
  /** 경사면 일사량(IV 스캔 조건). 통신 비정상이면 null */
  irradianceWm2: number | null;
  inverters: InverterControlStatus[];
};

/** 제어 요청 본문 */
export type ControlRequestBody = {
  inverterId: string;
  item: ControlRequest["item"];
  setting: ControlRequest["setting"];
};

/* ---------- IV 스캔 (IVS-006 ~ 008) ---------- */

export type IvScanStatus = "waiting" | "running" | "completed" | "failure";

export type IvScan = {
  id: string;
  plantId: string;
  inverterId: string;
  inverterName: string;
  requestedAt: string;
  status: IvScanStatus;
  finishedAt: string | null;
};

export type IvPoint = { v: number; i: number };

export type StringInfo = {
  /** 발전소 전체 번호 "S-013" */
  no: string;
  /** "스트링 1" */
  name: string;
  /** 마지막 스캔의 포인트. 스캔이 없으면 빈 배열 */
  points: IvPoint[];
};

export type InverterStrings = {
  inverterId: string;
  /** 마지막으로 완료된 스캔 */
  scan: { id: string; at: string; irradianceWm2: number } | null;
  strings: StringInfo[];
};

/* ---------- 설비 포인트 (PNT-001) ---------- */

export type EquipmentDevice = {
  /** 설비 ID. 서버는 "INV-001", "SEN-001", 가짜 API는 "p-haessal1-inv1", "p-haessal1-irr" */
  id: string;
  name: string;
  kind: DeviceKind;
};

export type EquipmentPoint = {
  deviceId: string;
  deviceName: string;
  key: PointKey;
  name: string;
  unit: string;
  /** 반올림 전 원값. 통신 비정상(OLD)이면 null */
  value: number | null;
  /** 마지막 수신 시각. 받은 적이 없으면 null */
  receivedAt: string | null;
  status: PointStatus;
};

export type PlantPoints = {
  plant: { id: string; name: string };
  updatedAt: string | null;
  /** 설비 선택 목록(필터와 관계없이 전부) */
  devices: EquipmentDevice[];
  /** 필터를 적용한 포인트 */
  points: EquipmentPoint[];
};

export type PointQuery = {
  plantId: string;
  deviceId?: string;
  status?: PointStatus | "";
  q?: string;
};

/* ---------- RTU 통신 이력 (RTU-001, RTU-002) ---------- */

export type Rtu = {
  id: string;
  /** "RTU-001" */
  name: string;
  plantId: string;
  plantName: string;
  /** MON-007과 같은 규칙. 비정상은 OLD로 표시 */
  commStatus: CommStatus;
  lastReceivedAt: string | null;
  /** 연결 설비 수: 인버터 + 일사량계 */
  deviceCount: number;
};

export type RtuLog = {
  id: string;
  at: string;
  /** 현재는 주기통신만 */
  type: "periodic";
  result: RtuLogResult;
  /** 실패면 null */
  responseMs: number | null;
  message: string;
};

export type RtuLogQuery = {
  /** YYYY-MM-DD, 포함 */
  from: string;
  to: string;
  result?: RtuLogResult | "";
  page?: number;
};

/* ---------- MLPE 정보 (MLPE-001 ~ 007) ---------- */

export type MlpePlant = {
  id: string;
  name: string;
  capacityKw: number;
  installedOn: string;
  moduleCount: number;
  zoneCount: number;
};

export type MlpeZone = { id: string; name: string; rows: number; cols: number };

export type MlpeModule = {
  /** "M01" */
  id: string;
  no: number;
  zoneId: string;
  /** 0부터 */
  row: number;
  col: number;
  stringNo: number;
  /** 스트링 안 연결 순서(1부터) */
  order: number;
};

export type MlpeLayout = {
  plantId: string;
  /** 모듈 정격(W) */
  ratedW: number;
  stringCount: number;
  zones: MlpeZone[];
  modules: MlpeModule[];
};

/** 실시간 (MLPE-004, 005). 값은 반올림 전 원값 */
export type MlpeRealtime = {
  plantId: string;
  /** 마지막 계측 시각(5분 경계). 오늘 계측이 없으면 null */
  measuredAt: string | null;
  modules: { id: string; powerW: number; todayKwh: number }[];
};

/** 이력 (MLPE-001, 002). 모듈별 선택 기간 실발전량 */
export type MlpeHistory = {
  plantId: string;
  unit: PeriodUnit;
  key: string;
  inProgress: boolean;
  modules: { id: string; energyKwh: number }[];
};

export type MlpeTrendUnit = "realtime" | PeriodUnit;

/** 모듈 계측 상세 추이 한 구간 (MLPE-003, 006). 아직 오지 않았거나 설치 전이면 값은 null */
export type MlpeTrendPoint = {
  /** 구간 시작 */
  start: string;
  /** 실발전량: 누적 전력량의 구간 차이 */
  actualKwh: number | null;
  /** 발전량: 출력의 시간 적분 */
  energyKwh: number | null;
  /** 구간 최대출력 */
  maxW: number | null;
};

export type MlpeTrend = {
  plantId: string;
  moduleId: string;
  unit: MlpeTrendUnit;
  /** 실시간은 오늘 날짜 */
  key: string;
  points: MlpeTrendPoint[];
};

/* ---------- 발전소·설비 관리 (PLNT-001 ~ 003, DEV-001 ~ 003) ---------- */

/** 발전소 기본 정보·계약 + 설비 구성 요약 */
export type PlantProfile = PlantInput & {
  id: string;
  businessId: string;
  equipment: {
    inverterCount: number;
    /** 연결 인버터 정격 합계 */
    inverterKw: number;
    sensorCount: number;
    /** MLPE 모듈 수. MLPE가 없으면 null */
    mlpeModuleCount: number | null;
  };
};

export type PlantProfileQuery = {
  businessId: string;
  q?: string;
  province?: string;
};
export type PlantProfileList = {
  items: PlantProfile[];
  /** 지역 필터 선택지: 볼 수 있는 발전소의 시·도(가나다순) */
  provinces: string[];
};

export type Device = {
  /** "INV-001", "SEN-001" */
  id: string;
  type: DeviceType;
  model: string;
  /** 인버터 정격(kW). 센서는 null */
  ratedKw: number | null;
  plantId: string | null;
  plantName: string | null;
};

/** 발전소 설비 탭: 그 발전소에 연결된 설비 + 미연결 설비 */
export type DeviceQuery = {
  plantId: string;
  type?: DeviceType | "";
  link?: "linked" | "unlinked" | "";
};

/* ---------- 시뮬레이터 (SIM-001 ~ 003) ---------- */

/** 가상 발전소 하나의 시뮬레이터 상태 */
export type SimPlant = {
  plantId: string;
  plantName: string;
  running: boolean;
  /** 마지막으로 시작·정지한 시각. 처음부터 실행 중이면 null */
  since: string | null;
  weather: SimWeather;
  /** 설비 구성: 인버터 수, RTU 이름 */
  inverterCount: number;
  rtuName: string;
};

export type SimulatorStatus = {
  /** 데이터 생성 주기(초). 가짜 데이터는 5분 고정 */
  intervalSec: number;
  plants: SimPlant[];
};

export type SimInjectionRecord = {
  id: string;
  plantId: string;
  plantName: string;
  target: InjectionTarget;
  /** "INV-04", "RTU-001" */
  targetName: string;
  type: InjectionType;
  startedAt: string;
  endsAt: string;
  status: InjectionStatus;
  requestedBy: string;
};

export type SimInjectionInput = {
  plantId: string;
  target: InjectionTarget;
  type: InjectionType;
  minutes: number;
};
