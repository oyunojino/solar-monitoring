package dev.solarmonitoring.domain.control;

import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * IV 스캔·기동정지 규칙 (IVS-005, IVS-006)
 *
 * <ul>
 *   <li>IV 스캔 실행 조건: 통신 정상, 운전 중(DC 전류 0.5 A 초과, MON-008과 같은 기준), 일사량 300 W/m² 이상
 *   <li>IV 스캔 상태: 대기 → 진행 → 완료/실패, 제한시간 3분(넘으면 실패)
 *   <li>기동·정지: 운전 중(정지 명령 상태가 아님)이면 정지만, 정지 중이면 기동만
 * </ul>
 */
public final class IvScanRules {

  public static final double MIN_IRRADIANCE_WM2 = 300;
  public static final Duration LIMIT = Duration.ofMinutes(3);

  /** 인버터마다 스트링 수와 스캔 한 번의 점 수(가짜 API와 같다) */
  public static final int STRINGS_PER_INVERTER = 12;

  public static final int POINTS_PER_SCAN = 21;

  private IvScanRules() {}

  /** 발전소 전체 스트링 번호: 인버터 순번(1부터)과 인버터 안 번호(1부터)로 */
  public static int plantStringNo(int inverterSeq, int stringNo) {
    return (inverterSeq - 1) * STRINGS_PER_INVERTER + stringNo;
  }

  /** "S-013" */
  public static String plantStringLabel(int plantStringNo) {
    return String.format(Locale.ROOT, "S-%03d", plantStringNo);
  }

  /** "스트링 1" */
  public static String stringLabel(int stringNo) {
    return "스트링 " + stringNo;
  }

  /** 운전 중: DC 전류가 운영 기준(0.5 A)을 넘는다. 통신 비정상(값 없음)이면 알 수 없음(null) */
  public static Boolean isRunning(Double dcCurrentA) {
    return dcCurrentA == null ? null : MonitoringRules.isRunning(dcCurrentA);
  }

  public enum ConditionKey {
    COMM,
    RUNNING,
    IRRADIANCE
  }

  /** 스캔 조건 하나. text 예: "통신 정상 (충족)" */
  public record Condition(ConditionKey key, boolean met, String text) {}

  private static String mark(boolean met) {
    return met ? "충족" : "불충족";
  }

  public static List<Condition> conditions(
      boolean commOk, Double dcCurrentA, Double irradianceWm2) {
    Boolean running = commOk ? isRunning(dcCurrentA) : null;
    Double irr = commOk ? irradianceWm2 : null;
    boolean irrMet = irr != null && irr >= MIN_IRRADIANCE_WM2;
    return List.of(
        new Condition(
            ConditionKey.COMM, commOk, "통신 " + (commOk ? "정상" : "비정상") + " (" + mark(commOk) + ")"),
        new Condition(
            ConditionKey.RUNNING,
            Boolean.TRUE.equals(running),
            running == null
                ? "운전 -- (확인 불가)"
                : "운전 " + (running ? "중" : "정지") + " (" + mark(running) + ")"),
        new Condition(
            ConditionKey.IRRADIANCE,
            irrMet,
            irr == null
                ? "일사량 -- (확인 불가)"
                : String.format(
                    Locale.ROOT,
                    "일사량 %,.0f W/m² (%.0f 이상 %s)",
                    irr,
                    MIN_IRRADIANCE_WM2,
                    mark(irrMet))));
  }

  /** 동작별로 지금 요청할 수 없는 이유. 요청할 수 있으면 null */
  public record ActionBlocks(String start, String stop, String scan) {}

  /** stopped: 정지 명령으로 멈춘 상태, busy: 처리 중인 요청(기동·정지·스캔 중 하나라도)이 있음 */
  public static ActionBlocks actionBlockReasons(
      boolean commOk, boolean stopped, boolean busy, List<Condition> conditions) {
    if (!commOk) {
      String old = "통신 비정상(OLD) 상태에서는 요청할 수 없습니다.";
      return new ActionBlocks(old, old, old);
    }
    if (busy) {
      String b = "처리 중인 요청이 있습니다. 결과가 나온 뒤 다시 요청하세요.";
      return new ActionBlocks(b, b, b);
    }
    String unmet =
        conditions.stream()
            .filter(c -> !c.met())
            .map(Condition::text)
            .collect(Collectors.joining(", "));
    // 정지 명령 직후에는 다음 주기통신 전까지 계측값이 운전 중으로 남을 수 있어 명령 상태도 본다.
    String scan =
        stopped ? "정지한 인버터는 스캔할 수 없습니다." : unmet.isEmpty() ? null : "스캔 조건을 충족하지 않습니다: " + unmet;
    return new ActionBlocks(
        stopped ? null : "운전 중인 인버터입니다.", stopped ? "이미 정지한 인버터입니다." : null, scan);
  }
}
