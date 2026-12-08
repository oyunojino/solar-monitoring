package dev.solarmonitoring.domain.plant;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.FieldCheck;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;

/** 프론트 domain/plant/profile.test.ts와 같은 사례(표시 형식 제외) */
class PlantRulesTest {

  static final PlantDraft OK =
      new PlantDraft(
          "새벽발전소",
          "경기 여주시",
          "499.0",
          "2024-03-02",
          GridType.HIGH,
          ContractType.FIXED,
          "158.0",
          "1.0");
  static final LocalDate TODAY = LocalDate.of(2026, 12, 3);

  /** OK 양식에서 한 항목만 바꾼다 */
  static PlantDraft with(String field, String value) {
    return new PlantDraft(
        field.equals("name") ? value : OK.name(),
        field.equals("region") ? value : OK.region(),
        field.equals("capacityKw") ? value : OK.capacityKw(),
        field.equals("installedOn") ? value : OK.installedOn(),
        OK.gridType(),
        OK.contractType(),
        field.equals("unitPrice") ? value : OK.unitPrice(),
        field.equals("recWeight") ? value : OK.recWeight());
  }

  static FieldCheck<PlantInput> check(PlantDraft d, List<String> taken) {
    return PlantRules.check(d, TODAY, taken);
  }

  static Map<String, String> errors(PlantDraft d) {
    return check(d, List.of()).errors();
  }

  static UnaryOperator<String> error(String field) {
    return v -> errors(with(field, v)).get(field);
  }

  @Test
  void 올바른_입력은_저장_값으로() {
    assertThat(check(with("name", "  새벽발전소 "), List.of()).value())
        .isEqualTo(
            new PlantInput(
                "새벽발전소", "경기 여주시", 499, "2024-03-02", GridType.HIGH, ContractType.FIXED, 158.0, 1));
  }

  @Test
  void 발전소명_필수_30자_이하_중복_불가() {
    var name = error("name");
    assertThat(name.apply(" ")).isEqualTo("발전소명을 입력하세요.");
    assertThat(name.apply("가".repeat(31))).isEqualTo("30자 이하로 입력하세요.");
    assertThat(name.apply("가".repeat(30))).isNull();
    assertThat(check(OK, List.of("새벽발전소")).errors().get("name")).isEqualTo("이미 있는 발전소명입니다.");
  }

  @Test
  void 설비용량_0점1에서_10000kW_소수_첫째_자리까지() {
    var cap = error("capacityKw");
    assertThat(cap.apply("")).isEqualTo("값을 입력하세요.");
    assertThat(cap.apply("0")).isEqualTo("0.1~10,000 kW 사이로 입력하세요.");
    assertThat(cap.apply("10000.1")).isEqualTo("0.1~10,000 kW 사이로 입력하세요.");
    assertThat(cap.apply("12.34")).isEqualTo("숫자를 소수 첫째 자리까지 입력하세요.");
    assertThat(cap.apply("-1")).isEqualTo("숫자를 소수 첫째 자리까지 입력하세요.");
    assertThat(cap.apply("0.1")).isNull();
    assertThat(cap.apply("10000")).isNull();
  }

  @Test
  void 준공일_날짜_오늘_이전_오늘_포함() {
    var day = error("installedOn");
    assertThat(day.apply("")).isEqualTo("준공일을 입력하세요.");
    assertThat(day.apply("2026-02-30")).isEqualTo("준공일을 입력하세요.");
    assertThat(day.apply("2026-12-04")).isEqualTo("오늘 이후 날짜는 입력할 수 없습니다.");
    assertThat(day.apply("2026-12-03")).isNull();
  }

  @Test
  void 계약_고정가격은_단가_0에서_1000원_현물은_단가_없음_REC_가중치_0점1에서_5() {
    assertThat(error("unitPrice").apply("1000.1")).isEqualTo("0~1,000원 사이로 입력하세요.");
    assertThat(error("unitPrice").apply("0")).isNull();

    var spot =
        new PlantDraft(
            OK.name(),
            OK.region(),
            OK.capacityKw(),
            OK.installedOn(),
            OK.gridType(),
            ContractType.SPOT,
            "아무 값",
            OK.recWeight());
    var input = check(spot, List.of()).value();
    assertThat(input.contractType()).isEqualTo(ContractType.SPOT);
    assertThat(input.unitPrice()).isNull();
    assertThat(input.recWeight()).isEqualTo(1);

    var rec = error("recWeight");
    assertThat(rec.apply("0")).isEqualTo("0.1~5.0 사이로 입력하세요.");
    assertThat(rec.apply("5.1")).isEqualTo("0.1~5.0 사이로 입력하세요.");
    assertThat(rec.apply("1.25")).isEqualTo("숫자를 소수 첫째 자리까지 입력하세요.");
  }

  @Test
  void 빈_등록_양식은_필수_항목_오류() {
    var empty = new PlantDraft("", "", "", "", GridType.HIGH, ContractType.FIXED, "", "1.0");
    assertThat(errors(empty).keySet())
        .containsExactly("name", "region", "capacityKw", "installedOn", "unitPrice");
  }

  @Test
  void API_숫자는_가짜_API와_같은_글자로_바꿔_검사한다() {
    var draft =
        PlantDraft.fromRequest("새벽발전소", "경기 여주시", 12.34, "2024-03-02", null, null, null, 1.0);
    assertThat(errors(draft))
        .containsEntry("capacityKw", "숫자를 소수 첫째 자리까지 입력하세요.")
        .containsEntry("unitPrice", "값을 입력하세요.");
  }

  @Test
  void 시도_추출과_전압_기준() {
    assertThat(PlantRules.provinceOf(" 전남 해남군")).isEqualTo("전남");
    assertThat(GridType.LOW.voltageType().code()).isEqualTo("phase");
    assertThat(GridType.HIGH.voltageType().code()).isEqualTo("line");
  }
}
