package dev.solarmonitoring.domain.monitoring;

/** 판정 기준값 (기능 정의서 판정 기준표, 자체 설정 값 포함) */
public final class Thresholds {

  /** 정전: 10V 이하 */
  public static final double OUTAGE_VOLTAGE_V = 10;

  /** 선간전압 380V±38V */
  public static final double LINE_VOLTAGE_NOMINAL = 380;

  public static final double LINE_VOLTAGE_TOLERANCE = 38;

  /** 상전압 220V±13V */
  public static final double PHASE_VOLTAGE_NOMINAL = 220;

  public static final double PHASE_VOLTAGE_TOLERANCE = 13;

  /** 통신: 데이터 기준시간 15분 내 주기통신 2개 이상 */
  public static final int COMM_WINDOW_MINUTES = 15;

  public static final int COMM_MIN_COUNT = 2;

  /** 운영: DC 전류 0.5A 초과 */
  public static final double RUNNING_DC_CURRENT_A = 0.5;

  /** 5분 구간 발전량 0.1kWh 이상이면 집계(설정 변경 가능) */
  public static final double INTERVAL_ENERGY_MIN_KWH = 0.1;

  /** 전압 평균에 넣는 최소값 10V */
  public static final double VOLTAGE_MIN_V = 10;

  private Thresholds() {}
}
