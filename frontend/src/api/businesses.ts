import { api } from "./client";
import type { Business } from "./types";

/** 계정에서 볼 수 있는 사업자. 관리자는 전체, 나머지는 소속 사업자만. */
export const getBusinesses = () => api.get<Business[]>("/api/businesses");
