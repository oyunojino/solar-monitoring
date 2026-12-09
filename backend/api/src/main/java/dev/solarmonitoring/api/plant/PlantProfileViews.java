package dev.solarmonitoring.api.plant;

import java.time.LocalDate;
import java.util.List;

/** 발전소 정보 응답 (PLNT-001 ~ 003). 프론트 api/types.ts의 PlantProfile과 같은 모양이다. */
public final class PlantProfileViews {

  private PlantProfileViews() {}

  /** 계약: 고정가격계약만 단가가 있다 */
  public record Contract(String type, Double unitPrice, double recWeight) {}

  /** 설비 구성 요약. MLPE가 없으면 mlpeModuleCount는 null */
  public record Equipment(
      int inverterCount, double inverterKw, int sensorCount, Integer mlpeModuleCount) {}

  public record PlantProfile(
      String id,
      String businessId,
      String name,
      String region,
      double capacityKw,
      LocalDate installedOn,
      String gridType,
      Contract contract,
      Equipment equipment) {}

  /** provinces: 볼 수 있는 발전소의 시·도(가나다순) */
  public record PlantProfileList(List<PlantProfile> items, List<String> provinces) {}
}
