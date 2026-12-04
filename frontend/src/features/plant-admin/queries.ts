import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getPlantProfile, getPlantProfiles } from "@/api/plantAdmin";
import { useBusinessQuery } from "@/features/business";

/** 발전소 목록·검색 (PLNT-001) */
export const usePlantProfiles = (q: string, province: string) =>
  useBusinessQuery(["plant-profiles", q, province], (businessId) =>
    getPlantProfiles({ businessId, q, province }),
  );

/** 발전소 상세 (PLNT-002) */
export const usePlantProfile = (plantId: string) =>
  useQuery({
    queryKey: ["plant-profile", plantId],
    queryFn: () => getPlantProfile(plantId),
    enabled: Boolean(plantId),
  });

/**
 * 발전소 정보·설비·MLPE 구성이 바뀌면 다른 화면(대시보드, 모니터링, MLPE 등)도 다시 받는다.
 * 이름·용량이 여러 화면에 쓰이므로 캐시 전체를 무효로 한다.
 */
export function useInvalidateAll() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
