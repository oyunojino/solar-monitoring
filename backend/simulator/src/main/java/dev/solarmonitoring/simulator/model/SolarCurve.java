package dev.solarmonitoring.simulator.model;

import java.time.LocalDate;

/** 일사 곡선, 계절, 날짜별 날씨 계수, 흔들림. 프론트 가짜 API(mocks/data/sim.ts)와 같은 식이다. 시각은 한국 시간 기준이다. */
public final class SolarCurve {

  public static final int INTERVAL_MIN = 5;
  public static final int SLOTS_PER_DAY = 24 * 60 / INTERVAL_MIN;

  private static final double SUNRISE_H = 6;
  private static final double DAYLIGHT_H = 13;

  /** 슬롯 s(0~288)의 일사 계수. 슬롯 시각 = 그날 0시 + 5분 × s */
  private static final double[] SUN = new double[SLOTS_PER_DAY + 1];

  static {
    for (int s = 0; s <= SLOTS_PER_DAY; s++) SUN[s] = sunFactor(s * INTERVAL_MIN / 60.0);
  }

  private SolarCurve() {}

  /** 일사 곡선(가상): 06시~19시 사인 곡선 */
  public static double sunFactor(double hour) {
    if (hour <= SUNRISE_H || hour >= SUNRISE_H + DAYLIGHT_H) return 0;
    return Math.sin(Math.PI * (hour - SUNRISE_H) / DAYLIGHT_H);
  }

  public static double sunAtSlot(int s) {
    return SUN[s];
  }

  /** 날짜 번호(1970-01-01부터 일수). 가짜 API의 dayIndex와 같다. */
  public static int dayIndex(LocalDate day) {
    return (int) day.toEpochDay();
  }

  /** 계절 계수: 5월 중순이 가장 크고 12월 말이 가장 작다. */
  public static double season(LocalDate day) {
    int doy = day.getDayOfYear();
    return 0.75 + 0.25 * Math.cos(2 * Math.PI * (doy - 135) / 365);
  }

  /** 날짜별 날씨 계수(발전소마다 다름). 비 0.3~0.45, 흐림 0.6~0.75, 구름 0.8~0.9, 맑음 0.92~1 */
  public static double dayWeatherFactor(int plantHash, LocalDate day) {
    double r = Rng.mix(plantHash, dayIndex(day), 17);
    if (r < 0.12) return 0.3 + r * 1.25;
    if (r < 0.3) return 0.6 + (r - 0.12) * 0.83;
    if (r < 0.5) return 0.8 + (r - 0.3) * 0.5;
    return 0.92 + (r - 0.5) * 0.16;
  }

  /** 날씨 계수 → 날씨 */
  public static Weather weatherKind(double factor) {
    if (factor < 0.5) return Weather.RAIN;
    if (factor < 0.78) return Weather.OVERCAST;
    if (factor < 0.91) return Weather.CLOUDY;
    return Weather.CLEAR;
  }

  /** 하루 중 분(0~1439)에 따라 조금씩 흔들리는 값(구름 흉내) */
  public static double wiggle(int hash, int minuteOfDay, double amount) {
    return 1 + amount * Math.sin(minuteOfDay * 0.7 + hash);
  }

  /** 슬롯 s의 흔들림(슬롯 시각 기준) */
  public static double wiggleAtSlot(int hash, int s, double amount) {
    return wiggle(hash, s * INTERVAL_MIN % 1440, amount);
  }
}
