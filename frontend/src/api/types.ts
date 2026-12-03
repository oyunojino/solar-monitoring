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
