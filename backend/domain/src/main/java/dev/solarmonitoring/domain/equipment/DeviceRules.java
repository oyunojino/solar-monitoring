package dev.solarmonitoring.domain.equipment;

import dev.solarmonitoring.domain.FieldCheck;
import dev.solarmonitoring.domain.NumberText;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 설비 등록 (DEV-001 ~ 003). 설비 ID는 서버가 붙인다(인버터 "INV-001", 센서 "SEN-001"). 입력 범위(자체 설정): 모델명 1~30자, 인버터
 * 정격 0.1~1,000 kW(소수 첫째 자리). 센서는 정격 없음.
 */
public final class DeviceRules {

  public static final int MODEL_MAX = 30;
  public static final double RATED_MIN_KW = 0.1;
  public static final double RATED_MAX_KW = 1_000;

  private DeviceRules() {}

  /** ratedText: 정격을 글자로(NumberText.of) */
  public static FieldCheck<DeviceInput> check(DeviceType type, String modelText, String ratedText) {
    Map<String, String> errors = new LinkedHashMap<>();
    String model = modelText == null ? "" : modelText.strip();
    if (model.isEmpty()) errors.put("model", "모델명을 입력하세요.");
    else if (model.length() > MODEL_MAX) errors.put("model", MODEL_MAX + "자 이하로 입력하세요.");
    Double ratedKw = null;
    if (!type.isSensor()) {
      String text = ratedText == null ? "" : ratedText;
      ratedKw = NumberText.parseDecimal1(text);
      if (text.isBlank()) errors.put("ratedKw", "값을 입력하세요.");
      else if (ratedKw == null) errors.put("ratedKw", "숫자를 소수 첫째 자리까지 입력하세요.");
      else if (ratedKw < RATED_MIN_KW || ratedKw > RATED_MAX_KW)
        errors.put(
            "ratedKw",
            NumberText.of(RATED_MIN_KW)
                + "~"
                + NumberText.format(RATED_MAX_KW, 0)
                + " kW 사이로 입력하세요.");
    }
    if (!errors.isEmpty()) return FieldCheck.failed(errors);
    return FieldCheck.ok(new DeviceInput(type, model, ratedKw));
  }

  /** 설비 ID: "INV-001", "SEN-001" */
  public static String deviceId(DeviceType type, long serial) {
    return String.format("%s-%03d", type.isSensor() ? "SEN" : "INV", serial);
  }

  /** 발전소 안 인버터 화면 이름: 순번 4 → "INV-04" */
  public static String inverterName(int plantSeq) {
    return String.format("INV-%02d", plantSeq);
  }
}
