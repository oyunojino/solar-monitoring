package dev.solarmonitoring.domain.plant;

import static dev.solarmonitoring.domain.NumberText.format;
import static dev.solarmonitoring.domain.NumberText.parseDecimal1;

import dev.solarmonitoring.domain.FieldCheck;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 발전소 기본 정보·계약 입력 검사 (PLNT-001 ~ 003). 범위(자체 설정): 발전소명 1~30자(중복 불가), 위치 1~40자, 설비용량 0.1~10,000 kW,
 * 준공일은 오늘 이전, 계약 단가 0~1,000원/kWh, REC 가중치 0.1~5.0. 숫자는 소수 첫째 자리까지.
 */
public final class PlantRules {

  public static final int NAME_MAX = 30;
  public static final int REGION_MAX = 40;
  public static final double[] CAPACITY_KW = {0.1, 10_000};
  public static final double[] UNIT_PRICE = {0, 1_000};
  public static final double[] REC_WEIGHT = {0.1, 5};

  private static final Pattern DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

  private PlantRules() {}

  private static boolean isDate(String s) {
    if (!DATE.matcher(s).matches()) return false;
    try {
      LocalDate.parse(s);
      return true;
    } catch (DateTimeException e) {
      return false;
    }
  }

  /** 범위 오류. digits는 범위 표시 소수 자리 */
  private static String rangeError(String text, double[] range, String unit, int digits) {
    if (text.isBlank()) return "값을 입력하세요.";
    Double v = parseDecimal1(text);
    if (v == null) return "숫자를 소수 첫째 자리까지 입력하세요.";
    double min = range[0], max = range[1];
    if (v < min || v > max) {
      return format(min, min % 1 != 0 ? 1 : digits)
          + "~"
          + format(max, digits)
          + unit
          + " 사이로 입력하세요.";
    }
    return null;
  }

  /** 입력을 검사한다. 오류가 없으면 저장할 값을 돌려준다. takenNames: 다른 발전소 이름(수정 중인 발전소 제외), today: 한국 시간 오늘 */
  public static FieldCheck<PlantInput> check(
      PlantDraft d, LocalDate today, Collection<String> takenNames) {
    Map<String, String> errors = new LinkedHashMap<>();
    String name = d.name().strip();
    String region = d.region().strip();
    if (name.isEmpty()) errors.put("name", "발전소명을 입력하세요.");
    else if (name.length() > NAME_MAX) errors.put("name", NAME_MAX + "자 이하로 입력하세요.");
    else if (takenNames.contains(name)) errors.put("name", "이미 있는 발전소명입니다.");
    if (region.isEmpty()) errors.put("region", "위치를 입력하세요.");
    else if (region.length() > REGION_MAX) errors.put("region", REGION_MAX + "자 이하로 입력하세요.");
    String capacity = rangeError(d.capacityKw(), CAPACITY_KW, " kW", 0);
    if (capacity != null) errors.put("capacityKw", capacity);
    if (!isDate(d.installedOn())) errors.put("installedOn", "준공일을 입력하세요.");
    else if (d.installedOn().compareTo(today.toString()) > 0)
      errors.put("installedOn", "오늘 이후 날짜는 입력할 수 없습니다.");
    if (d.contractType() == ContractType.FIXED) {
      String price = rangeError(d.unitPrice(), UNIT_PRICE, "원", 0);
      if (price != null) errors.put("unitPrice", price);
    }
    String rec = rangeError(d.recWeight(), REC_WEIGHT, "", 1);
    if (rec != null) errors.put("recWeight", rec);
    if (!errors.isEmpty()) return FieldCheck.failed(errors);
    return FieldCheck.ok(
        new PlantInput(
            name,
            region,
            parseDecimal1(d.capacityKw()),
            d.installedOn(),
            d.gridType(),
            d.contractType(),
            d.contractType() == ContractType.FIXED ? parseDecimal1(d.unitPrice()) : null,
            parseDecimal1(d.recWeight())));
  }

  /** 지역 필터용 시·도: "전남 해남군" → "전남" */
  public static String provinceOf(String region) {
    String t = region.strip();
    return t.isEmpty() ? "" : t.split("\\s+")[0];
  }
}
