package dev.solarmonitoring.domain.monitoring;

import static dev.solarmonitoring.domain.monitoring.Thresholds.*;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.alarm.AlarmType;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.List;

/** 실시간 모니터링 판정·집계 규칙 (기능 정의서 MON-006 ~ MON-016) */
public final class MonitoringRules {

  private MonitoringRules() {}

  /* ---------- MON-006 계통 상태 ---------- */

  /** 계통 상태. 전압은 MON-012 평균 전압(10V 이상 값의 평균)을 쓴다. 10V 이상 값이 하나도 없으면(0 또는 null) 정전이다. */
  public static GridStatus gridStatus(Double voltageV, VoltageType type) {
    if (voltageV == null || voltageV <= OUTAGE_VOLTAGE_V) return GridStatus.OUTAGE;
    boolean line = type == VoltageType.LINE;
    double nominal = line ? LINE_VOLTAGE_NOMINAL : PHASE_VOLTAGE_NOMINAL;
    double tolerance = line ? LINE_VOLTAGE_TOLERANCE : PHASE_VOLTAGE_TOLERANCE;
    return Math.abs(voltageV - nominal) <= tolerance
        ? GridStatus.NORMAL
        : GridStatus.ABNORMAL_VOLTAGE;
  }

  /* ---------- MON-007 통신 상태 ---------- */

  /** 데이터 기준시간부터 15분 안(기준시간 포함, 시작 경계 제외)에 주기통신을 2개 이상 정상 수신했으면 정상 */
  public static CommStatus commStatus(Collection<Instant> receivedAt, Instant referenceTime) {
    Instant from = referenceTime.minus(Duration.ofMinutes(COMM_WINDOW_MINUTES));
    long count =
        receivedAt.stream().filter(t -> t.isAfter(from) && !t.isAfter(referenceTime)).count();
    return count >= COMM_MIN_COUNT ? CommStatus.NORMAL : CommStatus.ABNORMAL;
  }

  /* ---------- MON-008 운영 상태 ---------- */

  /** DC 전류 0.5A 초과면 운영중, 이하면 정지, 통신 비정상이면 OLD */
  public static OperationStatus operationStatus(CommStatus comm, Double dcCurrentA) {
    if (comm == CommStatus.ABNORMAL) return OperationStatus.OLD;
    return isRunning(dcCurrentA == null ? 0 : dcCurrentA)
        ? OperationStatus.RUNNING
        : OperationStatus.STOPPED;
  }

  /** 운전 중: DC 전류가 0.5A를 넘는다 (MON-008, IVS-006) */
  public static boolean isRunning(double dcCurrentA) {
    return dcCurrentA > RUNNING_DC_CURRENT_A;
  }

  /* ---------- MON-009 / MON-016 최대출력 ---------- */

  /** 최대값과 발생 시각. 같은 값이면 처음 시각. 값이 없으면 0과 null */
  public static MaxValue maxWithFirstTime(Collection<TimedValue> series) {
    TimedValue best = null;
    for (TimedValue p : series) {
      if (best == null
          || p.value() > best.value()
          || (p.value() == best.value() && p.at().isBefore(best.at()))) {
        best = p;
      }
    }
    return best == null ? MaxValue.NONE : new MaxValue(best.value(), best.at());
  }

  /* ---------- MON-010 / MON-015 발전량 ---------- */

  /** 집계 대상 5분 구간인지 */
  public static boolean isCountedInterval(double kwh, double minKwh) {
    return kwh >= minKwh;
  }

  /** 5분 구간 발전량 합. 기준(0.1kWh) 미만 구간은 빼고, 반올림 전 원값으로 더한다. */
  public static double sumCountedEnergy(Collection<Double> intervalsKwh) {
    return sumCountedEnergy(intervalsKwh, INTERVAL_ENERGY_MIN_KWH);
  }

  public static double sumCountedEnergy(Collection<Double> intervalsKwh, double minKwh) {
    double sum = 0;
    for (double kwh : intervalsKwh) if (isCountedInterval(kwh, minKwh)) sum += kwh;
    return sum;
  }

  /** 시간대별 발전량 (MON-015). 한국 시간 0~23시 구간별 합 */
  public static double[] hourlyEnergy(Collection<TimedValue> intervals) {
    return hourlyEnergy(intervals, INTERVAL_ENERGY_MIN_KWH);
  }

  public static double[] hourlyEnergy(Collection<TimedValue> intervals, double minKwh) {
    double[] hours = new double[24];
    for (TimedValue v : intervals) {
      if (isCountedInterval(v.value(), minKwh))
        hours[v.at().atZone(Kst.ZONE).getHour()] += v.value();
    }
    return hours;
  }

  /* ---------- MON-011 발전시간 ---------- */

  /** 발전시간(시간) = 발전량 ÷ 발전소 용량 */
  public static double generationHours(double energyKwh, double capacityKw) {
    return capacityKw > 0 ? energyKwh / capacityKw : 0;
  }

  /* ---------- MON-012 전압 / MON-013 전류 ---------- */

  /** 전체 인버터 R, S, T 전압 중 10V 이상 값의 평균. 없으면 0 */
  public static double averageVoltage(List<PhaseValues> inverters) {
    double sum = 0;
    int n = 0;
    for (PhaseValues p : inverters) {
      for (double v : new double[] {p.r(), p.s(), p.t()}) {
        if (v >= VOLTAGE_MIN_V) {
          sum += v;
          n++;
        }
      }
    }
    return n > 0 ? sum / n : 0;
  }

  /** 인버터별 R, S, T 전류 평균을 구해 모두 더한다. */
  public static double totalCurrent(List<PhaseValues> inverters) {
    double sum = 0;
    for (PhaseValues p : inverters) sum += (p.r() + p.s() + p.t()) / 3;
    return sum;
  }

  /* ---------- MON-014 이용률 ---------- */

  /** 이용률(%) = 당일 발전량(kWh) ÷ (설비용량(kW) × 24h) × 100 */
  public static double utilizationPercent(double todayEnergyKwh, double capacityKw) {
    if (!(capacityKw > 0)) return 0;
    return todayEnergyKwh / (capacityKw * 24) * 100;
  }

  /* ---------- 인버터 상태 ---------- */

  private static final List<AlarmType> ALARM_PRIORITY =
      List.of(AlarmType.INVERTER_FAULT, AlarmType.COMM_LOSS, AlarmType.LOW_GENERATION);

  /** 통신 비정상이면 OLD → 해제되지 않은 알람이 있으면 가장 높은 등급의 유형 → DC 전류 0.5A 이하면 정지 → 정상 */
  public static InverterStatus inverterStatus(
      CommStatus comm, Collection<AlarmType> activeAlarmTypes, double dcCurrentA) {
    if (comm == CommStatus.ABNORMAL) return InverterStatus.OLD;
    for (AlarmType t : ALARM_PRIORITY) {
      if (activeAlarmTypes.contains(t)) {
        return switch (t) {
          case INVERTER_FAULT -> InverterStatus.FAULT;
          case COMM_LOSS -> InverterStatus.COMM_LOSS;
          default -> InverterStatus.LOW_GENERATION;
        };
      }
    }
    return isRunning(dcCurrentA) ? InverterStatus.OK : InverterStatus.STOPPED;
  }
}
