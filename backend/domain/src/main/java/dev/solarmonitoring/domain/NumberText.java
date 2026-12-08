package dev.solarmonitoring.domain;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 숫자 입력 검사 도우미. 프론트는 입력 글자를 검사하고 서버는 JSON 숫자를 받으므로, 숫자를 프론트 가짜 API와 같은 글자(JavaScript String(n))로 바꿔
 * 같은 규칙으로 검사한다.
 */
public final class NumberText {

  private static final Pattern DECIMAL1 = Pattern.compile("^\\d+(\\.\\d)?$");

  private NumberText() {}

  /** 숫자를 글자로: 499.0 → "499", 12.34 → "12.34". 없거나 유한하지 않으면 "" */
  public static String of(Double v) {
    if (v == null || !Double.isFinite(v)) return "";
    if (v == 0) return "0";
    return BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
  }

  /** 소수 첫째 자리까지의 0 이상 숫자. 아니면 null */
  public static Double parseDecimal1(String text) {
    String t = text == null ? "" : text.strip();
    return DECIMAL1.matcher(t).matches() ? Double.valueOf(t) : null;
  }

  /** 천단위 쉼표와 소수 자리: format(10000, 0) → "10,000" */
  public static String format(double v, int digits) {
    return String.format(Locale.ROOT, "%,." + digits + "f", v);
  }
}
