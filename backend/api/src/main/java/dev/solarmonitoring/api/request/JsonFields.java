package dev.solarmonitoring.api.request;

import tools.jackson.databind.JsonNode;

/** 요청 본문 읽기. 형식이 틀린 항목은 없는 값으로 보고, 입력 검사가 항목별 오류 문구를 낸다(가짜 API와 같다). */
public final class JsonFields {

  private JsonFields() {}

  public static JsonNode field(JsonNode node, String name) {
    return node == null || !node.isObject() ? null : node.get(name);
  }

  /** 글자 항목. 글자가 아니면 null */
  public static String text(JsonNode node, String name) {
    JsonNode v = field(node, name);
    return v != null && v.isString() ? v.asString() : null;
  }

  /** 숫자 항목. 숫자가 아니면 null */
  public static Double number(JsonNode node, String name) {
    JsonNode v = field(node, name);
    return v != null && v.isNumber() ? v.asDouble() : null;
  }
}
