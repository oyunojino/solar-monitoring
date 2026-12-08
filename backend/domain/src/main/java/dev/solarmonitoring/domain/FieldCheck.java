package dev.solarmonitoring.domain;

import java.util.Map;

/** 항목별 입력 검사 결과. 통과하면 value가 있고 errors는 비어 있다. errors는 항목 순서를 지킨다. */
public record FieldCheck<T>(T value, Map<String, String> errors) {

  public boolean ok() {
    return errors.isEmpty();
  }

  public static <T> FieldCheck<T> ok(T value) {
    return new FieldCheck<>(value, Map.of());
  }

  public static <T> FieldCheck<T> failed(Map<String, String> errors) {
    return new FieldCheck<>(null, errors);
  }
}
