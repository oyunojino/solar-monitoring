package dev.solarmonitoring.domain.equipment;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.period.PeriodRules;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.time.Instant;
import java.time.LocalDate;

/** RTU 통신 이력 (RTU-001, RTU-002). 통신상태는 MON-007과 같은 규칙으로 정상 / OLD만 쓴다. 로그는 90일(오늘 포함) 보관한다. */
public final class RtuRules {

  public static final int LOG_RETENTION_DAYS = 90;

  private RtuRules() {}

  /** 로그 결과. 중복: 같은 주기 데이터를 두 번 받음(수집 단계에서 제외, SIM-002) */
  public enum LogResult implements Coded {
    SUCCESS,
    FAILURE,
    DUPLICATE;

    @Override
    public String code() {
      return Coded.lower(this);
    }
  }

  /** "RTU-001" */
  public static String rtuName(long no) {
    return String.format("RTU-%03d", no);
  }

  private static LocalDate today(Instant now) {
    return now.atZone(Kst.ZONE).toLocalDate();
  }

  /** 보관 기간의 첫날(YYYY-MM-DD) */
  public static String oldestLogDay(Instant now) {
    return today(now).minusDays(LOG_RETENTION_DAYS - 1).toString();
  }

  /** 로그 조회 기간(YYYY-MM-DD, 둘 다 포함) */
  public record DayRange(String from, String to) {}

  private static String valid(String v) {
    return v != null && PeriodRules.parsePeriod(PeriodUnit.DAY, v) != null ? v : null;
  }

  /**
   * 로그 조회 기간을 맞춘다. 기본은 오늘 하루. 형식이 틀리거나 기간 전체가 보관 기간 밖이면 기본값, 끝이 오늘보다 뒤면 오늘, 시작이 보관 기간보다 앞이면 보관 첫날,
   * 시작이 끝보다 늦으면 시작을 끝과 같게.
   */
  public static DayRange clampLogRange(String from, String to, Instant now) {
    String today = today(now).toString();
    String oldest = oldestLogDay(now);
    String end = valid(to) != null ? to : today;
    if (end.compareTo(today) > 0) end = today;
    if (end.compareTo(oldest) < 0) return new DayRange(today, today);
    String start = valid(from) != null ? from : end;
    if (start.compareTo(oldest) < 0) start = oldest;
    if (start.compareTo(end) > 0) start = end;
    return new DayRange(start, end);
  }
}
