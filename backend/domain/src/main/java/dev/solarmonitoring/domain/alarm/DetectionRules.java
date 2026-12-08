package dev.solarmonitoring.domain.alarm;

import static dev.solarmonitoring.domain.monitoring.Thresholds.COMM_MIN_COUNT;
import static dev.solarmonitoring.domain.monitoring.Thresholds.COMM_WINDOW_MINUTES;

import dev.solarmonitoring.domain.monitoring.CommStatus;
import dev.solarmonitoring.domain.monitoring.GridStatus;
import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;

/** 수신 데이터로 이상을 판단하는 규칙 (ALM-001). 발생·해제는 AlarmRules가 맡는다. */
public final class DetectionRules {

  /** 발전 저하: 판정하는 최소 일사량(W/m², 자체 설정 값) */
  public static final double LOW_GENERATION_MIN_IRRADIANCE = 300;

  /** 발전 저하: 같은 발전소 다른 인버터 평균(정격당 출력) 대비 비율(자체 설정 값) */
  public static final double LOW_GENERATION_RATIO = 0.8;

  /** 발전 저하: 이만큼 연속한 5분 구간이 저하면 알람(30분, 자체 설정 값) */
  public static final int LOW_GENERATION_SLOTS = 6;

  private DetectionRules() {}

  /* ---------- 발전 저하 ---------- */

  /** 인버터 하나의 정격당 출력(kW/kW) */
  public record Output(String deviceId, double activeKw, double ratedKw) {
    double perRated() {
      return ratedKw > 0 ? activeKw / ratedKw : 0;
    }
  }

  /** 구간 하나의 발전 저하 판정 결과. 판정할 수 없으면(일사량 부족, 비교 대상 없음) null */
  public static Boolean isLowGeneration(Output target, List<Output> plant, Double irradianceWm2) {
    if (irradianceWm2 == null || irradianceWm2 < LOW_GENERATION_MIN_IRRADIANCE) return null;
    List<Output> peers =
        plant.stream().filter(o -> !o.deviceId().equals(target.deviceId())).toList();
    if (peers.isEmpty()) return null;
    double peerAvg = peers.stream().mapToDouble(Output::perRated).average().orElse(0);
    if (peerAvg <= 0) return null;
    return target.perRated() < peerAvg * LOW_GENERATION_RATIO;
  }

  /**
   * 연속 저하 구간 수를 갱신한다. 판정할 수 없는 구간(null)은 세지 않고 그대로 둔다.
   *
   * @return 새 연속 수
   */
  public static int nextLowCount(int count, Boolean low) {
    if (low == null) return count;
    return low ? count + 1 : 0;
  }

  /** 연속 저하 구간이 30분 이상이면 이상 */
  public static boolean lowGenerationAbnormal(int count) {
    return count >= LOW_GENERATION_SLOTS;
  }

  /* ---------- 계통 이상 ---------- */

  /** 계통 이상 내용(정전 감지, 전압 이상). 정상이면 null */
  public static String gridDetail(GridStatus status) {
    return switch (status) {
      case OUTAGE -> "정전 감지";
      case ABNORMAL_VOLTAGE -> "전압 이상";
      case NORMAL -> null;
    };
  }

  /* ---------- 통신 두절 ---------- */

  /**
   * 통신 상태가 비정상이 된 시각. now 기준 정상(15분 안 2회 이상)이면 null. 받은 적이 없으면 판정하지 않고 null.
   *
   * <p>두 번째로 최근에 받은 시각 + 15분부터 비정상이다(그 뒤로는 15분 안에 1회 이하). 한 번만 받았으면 그 시각부터다.
   */
  public static Instant commLostSince(Collection<Instant> receivedAt, Instant now) {
    if (receivedAt.isEmpty()) return null;
    if (MonitoringRules.commStatus(receivedAt, now) == CommStatus.NORMAL) return null;
    List<Instant> recent =
        receivedAt.stream().filter(t -> !t.isAfter(now)).sorted(Comparator.reverseOrder()).toList();
    if (recent.isEmpty()) return null;
    if (recent.size() < COMM_MIN_COUNT) return recent.getFirst();
    return recent.get(COMM_MIN_COUNT - 1).plus(Duration.ofMinutes(COMM_WINDOW_MINUTES));
  }

  /* ---------- 알람 내용 ---------- */

  /** 알람 문구. 예: "INV-03 통신 두절", "RTU 통신 두절", "계통 이상(정전 감지)" */
  public static String message(AlarmType type, String inverterName, String detail) {
    if (type == AlarmType.GRID_FAULT) return "계통 이상(" + (detail != null ? detail : "정전 감지") + ")";
    if (inverterName != null) return inverterName + " " + label(type);
    return type == AlarmType.COMM_LOSS ? "RTU 통신 두절" : label(type);
  }

  public static String label(AlarmType type) {
    return switch (type) {
      case GRID_FAULT -> "계통 이상";
      case INVERTER_FAULT -> "인버터 고장";
      case COMM_LOSS -> "통신 두절";
      case LOW_GENERATION -> "발전 저하";
    };
  }
}
