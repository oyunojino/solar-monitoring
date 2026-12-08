package dev.solarmonitoring.domain.control;

/** 제어 설정값. 프론트 ControlSetting과 같은 모양이다(kind로 구분). */
public sealed interface ControlSetting {

  /** 유효전력: 정격의 % */
  record Percent(double value) implements ControlSetting {}

  /** 무효전력(kvar). +는 지상, −는 진상 */
  record Kvar(double value) implements ControlSetting {}

  /** 역률과 지상·진상 */
  record PowerFactor(Direction mode, double value) implements ControlSetting {}

  /** 유효전력 출력 제한 해제 */
  record Mppt() implements ControlSetting {}

  enum Direction {
    LAGGING,
    LEADING
  }
}
