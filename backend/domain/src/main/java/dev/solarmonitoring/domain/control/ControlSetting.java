package dev.solarmonitoring.domain.control;

import java.util.Locale;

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
    LEADING;

    public String code() {
      return name().toLowerCase(Locale.ROOT);
    }

    /** 없으면 null */
    public static Direction fromCode(String code) {
      for (Direction d : values()) if (d.code().equals(code)) return d;
      return null;
    }
  }

  /**
   * 펼친 모양. JSON과 메시지에 그대로 쓴다: {"kind":"percent","value":80},
   * {"kind":"power_factor","mode":"leading", "value":0.95}, {"kind":"mppt"}. 쓰지 않는 칸은 null
   */
  record Flat(String kind, Double value, String mode) {}

  default Flat flat() {
    return switch (this) {
      case Percent p -> new Flat("percent", p.value(), null);
      case Kvar k -> new Flat("kvar", k.value(), null);
      case PowerFactor pf -> new Flat("power_factor", pf.value(), pf.mode().code());
      case Mppt m -> new Flat("mppt", null, null);
    };
  }

  /** 펼친 모양에서 되돌린다. 모양이 맞지 않으면(값 없음, 모르는 kind, 역률 방향 없음) null */
  static ControlSetting of(Flat f) {
    if (f == null || f.kind() == null) return null;
    Double v = f.value();
    boolean finite = v != null && Double.isFinite(v);
    return switch (f.kind()) {
      case "percent" -> finite ? new Percent(v) : null;
      case "kvar" -> finite ? new Kvar(v) : null;
      case "power_factor" -> {
        Direction d = Direction.fromCode(f.mode());
        yield finite && d != null ? new PowerFactor(d, v) : null;
      }
      case "mppt" -> new Mppt();
      default -> null;
    };
  }
}
