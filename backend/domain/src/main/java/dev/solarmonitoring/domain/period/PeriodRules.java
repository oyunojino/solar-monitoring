package dev.solarmonitoring.domain.period;

import dev.solarmonitoring.domain.Kst;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.regex.Pattern;

/** 발전소 모니터링 기간 규칙 (PMON-001 ~ PMON-013, HIS-001). 날짜 경계는 한국 시간이다. */
public final class PeriodRules {

  /** 가동률: 일사량 50W/m² 이상이면 발전 가능 시간 */
  public static final double AVAILABILITY_IRRADIANCE_WM2 = 50;

  /** 이력 조회 기간 최대 일수(1년, 자체 설정 값) */
  public static final int HISTORY_MAX_DAYS = 366;

  private static final Pattern DAY = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");
  private static final Pattern MONTH = Pattern.compile("^(\\d{4})-(\\d{2})$");
  private static final Pattern YEAR = Pattern.compile("^(\\d{4})$");

  private PeriodRules() {}

  private static ZonedDateTime kst(Instant t) {
    return t.atZone(Kst.ZONE);
  }

  private static Instant startOf(LocalDate d) {
    return d.atStartOfDay(Kst.ZONE).toInstant();
  }

  /** 시각이 속한 기간의 키 */
  public static String periodKey(PeriodUnit unit, Instant at) {
    LocalDate d = kst(at).toLocalDate();
    return switch (unit) {
      case YEAR -> String.format("%04d", d.getYear());
      case MONTH -> String.format("%04d-%02d", d.getYear(), d.getMonthValue());
      case DAY -> d.toString();
    };
  }

  /** 키를 기간으로. 형식이 틀리거나 없는 날짜면 null */
  public static Period parsePeriod(PeriodUnit unit, String key) {
    if (key == null) return null;
    var m =
        switch (unit) {
          case DAY -> DAY.matcher(key);
          case MONTH -> MONTH.matcher(key);
          case YEAR -> YEAR.matcher(key);
        };
    if (!m.matches()) return null;
    int y = Integer.parseInt(m.group(1));
    int mo = m.groupCount() >= 2 ? Integer.parseInt(m.group(2)) : 1;
    int d = m.groupCount() >= 3 ? Integer.parseInt(m.group(3)) : 1;
    LocalDate start;
    try {
      start = LocalDate.of(y, mo, d);
    } catch (DateTimeException e) {
      return null;
    }
    LocalDate end =
        switch (unit) {
          case DAY -> start.plusDays(1);
          case MONTH -> start.plusMonths(1);
          case YEAR -> start.plusYears(1);
        };
    return new Period(unit, key, startOf(start), startOf(end));
  }

  /** 조회할 수 있는 기간인지. 설치일 이전에 끝나거나 아직 시작하지 않은 기간은 안 된다. */
  public static PeriodCheck checkPeriod(Period period, LocalDate installedOn, Instant now) {
    if (period == null) return PeriodCheck.INVALID;
    if (!period.end().isAfter(startOf(installedOn))) return PeriodCheck.BEFORE_INSTALL;
    if (period.start().isAfter(now)) return PeriodCheck.FUTURE;
    return PeriodCheck.OK;
  }

  /** 집계 끝 시각과 진행 여부 */
  public record Until(Instant until, boolean inProgress) {}

  /** 집계 끝 시각. 진행 중인 기간은 조회 시점까지 */
  public static Until periodUntil(Period period, Instant now) {
    return now.isBefore(period.end()) ? new Until(now, true) : new Until(period.end(), false);
  }

  /** 시작과 끝(포함하지 않음) */
  public record Range(Instant start, Instant until) {}

  /**
   * 비교 기간 (PMON-005, PMON-012). 일간은 전일, 월간은 전년 동월, 년간은 전년. 진행 중인 기간은 같은 길이(같은 시각)까지만 비교한다. 2월 29일의
   * 전년은 2월 28일이다.
   */
  public static Range comparisonPeriod(Period period, Instant until) {
    if (period.unit() == PeriodUnit.DAY) {
      return new Range(
          kst(period.start()).minusDays(1).toInstant(), kst(until).minusDays(1).toInstant());
    }
    return new Range(
        kst(period.start()).minusYears(1).toInstant(), kst(until).minusYears(1).toInstant());
  }

  /** 증감률(%). 비교 값이 0 이하이거나 없으면 null */
  public static Double changePercent(double current, Double previous) {
    if (previous == null || !(previous > 0)) return null;
    return (current - previous) / previous * 100;
  }

  /** 일 평균 대상 기간과 일수 */
  public record AverageRange(Instant start, Instant until, int days) {}

  /** 일 평균의 대상 기간 (PMON-007). 진행 중인 기간은 전일까지, 설치일 이후만 센다. */
  public static AverageRange averageRange(Period period, LocalDate installedOn, Instant now) {
    Instant installed = startOf(installedOn);
    Instant start = installed.isAfter(period.start()) ? installed : period.start();
    Instant until = now.isBefore(period.end()) ? startOf(kst(now).toLocalDate()) : period.end();
    long days = ChronoUnit.DAYS.between(kst(start).toLocalDate(), kst(until).toLocalDate());
    return new AverageRange(start, until, (int) Math.max(0, days));
  }

  /** 일 평균 발전량. 대상 일수가 0이면 null */
  public static Double dailyAverage(double energyKwh, int days) {
    return days > 0 ? energyKwh / days : null;
  }

  /** 가동률 계산용 5분 구간 */
  public record AvailabilitySlot(double irradianceWm2, boolean running, boolean commOk) {}

  /** 가동률 집계: 발전 가능 구간 수와 그중 운전 구간 수 */
  public static final class AvailabilityCount {
    private int possible;
    private int running;

    /** 5분 구간 하나를 더한다. 통신 두절 구간과 일사량 50W/m² 미만은 뺀다. */
    public void add(AvailabilitySlot slot) {
      if (!slot.commOk() || slot.irradianceWm2() < AVAILABILITY_IRRADIANCE_WM2) return;
      possible++;
      if (slot.running()) running++;
    }

    /** 운전 시간 ÷ 발전 가능 시간 × 100. 발전 가능 시간이 없으면 null */
    public Double percent() {
      return possible > 0 ? (double) running / possible * 100 : null;
    }
  }

  /**
   * 가동률(%) (PMON-013) = 운전 시간 ÷ 발전 가능 시간 × 100. 발전 가능 시간은 일사량 50W/m² 이상인 시간이고, 통신 두절 구간은 양쪽에서 뺀다.
   */
  public static Double availabilityPercent(Collection<AvailabilitySlot> slots) {
    var count = new AvailabilityCount();
    slots.forEach(count::add);
    return count.percent();
  }

  /** 이력 조회 기간 검사 결과. 오류면 range는 null */
  public record DateRangeResult(Range range, DateRangeError error) {}

  public enum DateRangeError {
    /** 형식이 틀리거나 시작이 끝보다 늦음 */
    INVALID,
    /** 1년을 넘음 */
    TOO_LONG
  }

  /** 이력 조회 기간 (HIS-001). from, to는 YYYY-MM-DD이고 둘 다 포함한다. 결과는 시작일 0시부터 종료일 다음 날 0시 전까지 */
  public static DateRangeResult parseDateRange(String from, String to) {
    Period start = parsePeriod(PeriodUnit.DAY, from);
    Period end = parsePeriod(PeriodUnit.DAY, to);
    if (start == null || end == null || start.start().isAfter(end.start())) {
      return new DateRangeResult(null, DateRangeError.INVALID);
    }
    long days =
        ChronoUnit.DAYS.between(kst(start.start()).toLocalDate(), kst(end.end()).toLocalDate());
    if (days > HISTORY_MAX_DAYS) return new DateRangeResult(null, DateRangeError.TOO_LONG);
    return new DateRangeResult(new Range(start.start(), end.end()), null);
  }
}
