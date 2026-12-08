package dev.solarmonitoring.domain.simulator;

import dev.solarmonitoring.domain.NumberText;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 시뮬레이터 (SIM-001 ~ 003)
 *
 * <ul>
 *   <li>계측 주기는 5분
 *   <li>이상 상황 주입: 장애(출력 0, 인버터 고장 알람), 지연(수신 멈춤 → 끝나면 밀린 데이터 수신), 중복 데이터(RTU 로그에 "중복", 수집 단계에서 제외).
 *       지속 시간 1~60분. 장애는 인버터에만
 * </ul>
 */
public final class SimulatorRules {

  public static final Duration DATA_INTERVAL = Duration.ofMinutes(5);
  public static final int DURATION_MIN_MINUTES = 1;
  public static final int DURATION_MAX_MINUTES = 60;

  private static final Pattern INTEGER = Pattern.compile("^\\d+$");

  private SimulatorRules() {}

  /** 주입 대상: 인버터 또는 RTU */
  public enum TargetKind {
    INVERTER,
    RTU
  }

  /** 대상별 주입 유형: 장애는 인버터만 */
  public static List<InjectionType> typesFor(TargetKind target) {
    return target == TargetKind.RTU
        ? List.of(InjectionType.DELAY, InjectionType.DUPLICATE)
        : List.of(InjectionType.values());
  }

  /** 지속 시간 검사 결과. 통과하면 error는 null */
  public record DurationCheck(int minutes, String error) {
    public boolean ok() {
      return error == null;
    }
  }

  /** 지속 시간(분) 검사: 1~60 정수 */
  public static DurationCheck checkDuration(String text) {
    String t = text == null ? "" : text.strip();
    if (t.isEmpty()) return new DurationCheck(0, "지속 시간을 입력하세요.");
    if (!INTEGER.matcher(t).matches()
        || t.length() > 3
        || Integer.parseInt(t) < DURATION_MIN_MINUTES
        || Integer.parseInt(t) > DURATION_MAX_MINUTES) {
      return new DurationCheck(
          0, DURATION_MIN_MINUTES + "~" + DURATION_MAX_MINUTES + "분 사이 정수로 입력하세요.");
    }
    return new DurationCheck(Integer.parseInt(t), null);
  }

  /** API로 받은 숫자 검사 */
  public static DurationCheck checkDuration(Double minutes) {
    return checkDuration(NumberText.of(minutes));
  }

  /** 진행 중인지: 끝 시각 전이면 진행, 같거나 지나면 종료 */
  public static boolean isRunning(Instant endsAt, Instant now) {
    return now.isBefore(endsAt);
  }
}
