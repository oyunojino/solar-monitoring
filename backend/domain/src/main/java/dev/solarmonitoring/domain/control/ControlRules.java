package dev.solarmonitoring.domain.control;

import java.math.BigDecimal;
import java.time.Duration;

/**
 * 인버터 제어 규칙 (CTL-006)
 *
 * <ul>
 *   <li>유효전력: 정격의 0~100 %(정수) 또는 MPPT(출력 제한 해제)
 *   <li>무효전력: 역률 0.90 범위 안. |Q| ≤ P × tan(acos 0.90), P는 현재 유효전력. +는 지상, −는 진상
 *   <li>역률: 지상·진상 0.90~1.00 (0.01 단위)
 *   <li>시간초과 30초 (판정 기준: 운영 시간값)
 * </ul>
 */
public final class ControlRules {

  public static final Duration TIMEOUT = Duration.ofSeconds(30);
  public static final double MIN_POWER_FACTOR = 0.9;

  /** tan(acos 0.90) ≈ 0.4843 */
  public static final double REACTIVE_RATIO = Math.tan(Math.acos(MIN_POWER_FACTOR));

  private ControlRules() {}

  /** 무효전력 허용 한계(kvar, 절댓값). 소수 첫째 자리로 내림해 입력 범위와 맞춘다. */
  public static double reactiveLimitKvar(Double activeKw) {
    if (activeKw == null || !(activeKw > 0)) return 0;
    return Math.floor(activeKw * REACTIVE_RATIO * 10) / 10;
  }

  /** 역률 = P / √(P² + Q²). 유효전력이 없으면 null */
  public static Double powerFactor(double activeKw, double reactiveKvar) {
    return activeKw > 0 ? activeKw / Math.hypot(activeKw, reactiveKvar) : null;
  }

  /** 검사 결과. 통과하면 message는 null */
  public record Validation(ControlSetting setting, String message) {
    public boolean ok() {
      return message == null;
    }

    static Validation ok(ControlSetting s) {
      return new Validation(s, null);
    }

    static Validation error(String message) {
      return new Validation(null, message);
    }
  }

  /** 소수 자릿수. 2.50은 1자리 */
  static int decimals(double v) {
    if (!Double.isFinite(v)) return Integer.MAX_VALUE;
    return Math.max(0, BigDecimal.valueOf(v).stripTrailingZeros().scale());
  }

  /** 제어 화면 항목(유효전력, 무효전력, 역률)의 설정값 검사. activeKw는 인버터의 현재 유효전력(무효전력 한계 계산용) */
  public static Validation validate(ControlItem item, ControlSetting setting, Double activeKw) {
    return switch (item) {
      case ACTIVE_POWER ->
          switch (setting) {
            case ControlSetting.Mppt m -> Validation.ok(m);
            case ControlSetting.Percent p
                when decimals(p.value()) == 0 && p.value() >= 0 && p.value() <= 100 ->
                Validation.ok(p);
            case ControlSetting.Percent p -> Validation.error("유효전력은 정격의 0~100 % 사이 정수로 입력하세요.");
            default -> mismatch();
          };
      case REACTIVE_POWER -> {
        if (!(setting instanceof ControlSetting.Kvar k)) yield mismatch();
        double limit = reactiveLimitKvar(activeKw);
        if (limit == 0) yield Validation.error("유효전력이 없어 무효전력을 지정할 수 없습니다.");
        if (decimals(k.value()) > 1 || Math.abs(k.value()) > limit) {
          yield Validation.error(
              String.format("무효전력은 -%.1f ~ %.1f kvar(소수 첫째 자리까지)로 입력하세요.", limit, limit));
        }
        // -0은 0으로
        yield Validation.ok(new ControlSetting.Kvar(k.value() == 0 ? 0 : k.value()));
      }
      case POWER_FACTOR -> {
        if (!(setting instanceof ControlSetting.PowerFactor pf) || pf.mode() == null)
          yield mismatch();
        if (decimals(pf.value()) > 2 || pf.value() < MIN_POWER_FACTOR || pf.value() > 1) {
          yield Validation.error("역률은 0.90~1.00 사이로 입력하세요(소수 둘째 자리까지).");
        }
        yield Validation.ok(pf);
      }
      default -> Validation.error("제어 화면에서 보낼 수 없는 항목입니다.");
    };
  }

  private static Validation mismatch() {
    return Validation.error("설정값이 제어 항목과 맞지 않습니다.");
  }

  /** 제어를 요청할 수 없는 이유. 없으면 null */
  public static String blockReason(boolean commOk, boolean pending) {
    if (!commOk) return "통신 비정상(OLD) 인버터는 제어를 요청할 수 없습니다.";
    if (pending) return "처리 중인 제어 요청이 있습니다. 결과가 나온 뒤 다시 요청하세요.";
    return null;
  }
}
