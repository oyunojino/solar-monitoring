import { api } from "./client";
import type { Me } from "./types";

export const getMe = () => api.get<Me>("/api/me");

/** 관리자가 조회 기준 사업자를 바꾼다. 다음 로그인 때도 이 사업자로 시작한다. */
export const updateMyBusiness = (businessId: string) =>
  api.put<Me>("/api/me/business", { businessId });
