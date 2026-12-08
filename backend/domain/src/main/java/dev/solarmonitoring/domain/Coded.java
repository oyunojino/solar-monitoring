package dev.solarmonitoring.domain;

/** API와 DB에 쓰는 글자 값("abnormal_voltage")이 있는 enum */
public interface Coded {

  String code();

  /** 글자 값에 맞는 상수. 없으면 null */
  static <E extends Enum<E> & Coded> E fromCode(Class<E> type, String code) {
    for (E e : type.getEnumConstants()) {
      if (e.code().equals(code)) return e;
    }
    return null;
  }

  /** 상수 이름을 소문자로: ABNORMAL_VOLTAGE → abnormal_voltage */
  static String lower(Enum<?> e) {
    return e.name().toLowerCase(java.util.Locale.ROOT);
  }
}
