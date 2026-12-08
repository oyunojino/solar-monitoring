package dev.solarmonitoring.domain;

import java.time.Instant;
import java.time.LocalDateTime;

/** 테스트용 한국 시간 */
public final class KstTimes {

  private KstTimes() {}

  public static Instant kst(int year, int month, int day, int hour, int minute, int second) {
    return LocalDateTime.of(year, month, day, hour, minute, second).atZone(Kst.ZONE).toInstant();
  }

  public static Instant kst(int year, int month, int day) {
    return kst(year, month, day, 0, 0, 0);
  }
}
