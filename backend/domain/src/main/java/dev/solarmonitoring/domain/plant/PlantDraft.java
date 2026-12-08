package dev.solarmonitoring.domain.plant;

import dev.solarmonitoring.domain.NumberText;

/** 검사 전 입력(글자 그대로). 오류 항목 이름은 프론트 PlantDraft와 같다. */
public record PlantDraft(
    String name,
    String region,
    String capacityKw,
    String installedOn,
    GridType gridType,
    ContractType contractType,
    String unitPrice,
    String recWeight) {

  /** API로 받은 값을 검사용 글자로. 숫자는 NumberText 규칙, 없는 값은 빈 글자, 연계·계약 기본값은 고압·고정가격 */
  public static PlantDraft fromRequest(
      String name,
      String region,
      Double capacityKw,
      String installedOn,
      GridType gridType,
      ContractType contractType,
      Double unitPrice,
      Double recWeight) {
    return new PlantDraft(
        name == null ? "" : name,
        region == null ? "" : region,
        NumberText.of(capacityKw),
        installedOn == null ? "" : installedOn,
        gridType == null ? GridType.HIGH : gridType,
        contractType == null ? ContractType.FIXED : contractType,
        NumberText.of(unitPrice),
        NumberText.of(recWeight));
  }
}
