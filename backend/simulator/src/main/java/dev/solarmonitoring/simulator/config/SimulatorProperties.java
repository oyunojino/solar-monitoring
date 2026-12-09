package dev.solarmonitoring.simulator.config;

import java.time.Duration;
import java.time.Period;
import java.util.List;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 시뮬레이터 설정 (application.yaml의 simulator).
 *
 * @param enabled 데이터 생성 여부(테스트에서 끈다)
 * @param backfill 과거 데이터를 채울 기간(오늘 0시 기준, 설치일과 마지막 저장 시각 이후만)
 * @param tick 전송 확인 주기
 * @param maxSlotsPerTick 한 번에 만들 발전소별 최대 슬롯 수(과거 채우기 속도, 기본 7일치)
 * @param reload DB 설정을 다시 읽는 주기
 * @param defaultPerformance 시나리오가 없는 발전소의 발전 성능
 * @param demoAnomalies 시작 시각 기준 데모 이상 상황(통신 두절, 정전)을 켤지
 * @param plants 발전소별 데모 시나리오(발전소 ID → 시나리오)
 * @param control 제어 명령 응답 시간
 */
@ConfigurationProperties("simulator")
public record SimulatorProperties(
    boolean enabled,
    Period backfill,
    Duration tick,
    int maxSlotsPerTick,
    Duration reload,
    double defaultPerformance,
    boolean demoAnomalies,
    Map<String, PlantScenario> plants,
    Control control) {

  public SimulatorProperties {
    if (backfill == null) backfill = Period.ofMonths(13);
    if (tick == null) tick = Duration.ofSeconds(1);
    if (maxSlotsPerTick == 0) maxSlotsPerTick = 2016;
    if (reload == null) reload = Duration.ofMinutes(1);
    if (defaultPerformance == 0) defaultPerformance = 0.45;
    if (plants == null) plants = Map.of();
    if (control == null) control = Control.DEFAULT;
  }

  /**
   * 제어 명령 응답 시간.
   *
   * @param replyMin 제어·기동정지 결과까지 최소
   * @param replyMax 제어·기동정지 결과까지 최대
   * @param scanStart IV 스캔 진행 시작까지
   * @param scanRun IV 스캔 진행 시간(제한시간 3분 안)
   */
  public record Control(
      Duration replyMin, Duration replyMax, Duration scanStart, Duration scanRun) {

    public static final Control DEFAULT =
        new Control(
            Duration.ofSeconds(1),
            Duration.ofSeconds(3),
            Duration.ofSeconds(2),
            Duration.ofSeconds(20));

    public Control {
      if (replyMin == null) replyMin = DEFAULT.replyMin();
      if (replyMax == null) replyMax = DEFAULT.replyMax();
      if (scanStart == null) scanStart = DEFAULT.scanStart();
      if (scanRun == null) scanRun = DEFAULT.scanRun();
    }
  }

  public PlantScenario scenarioOf(String plantId) {
    return plants.getOrDefault(plantId, PlantScenario.NONE);
  }

  /**
   * 발전소 데모 시나리오.
   *
   * @param performance 정격 대비 평균 발전 성능(없으면 기본값)
   * @param derated 출력 저하 인버터: 발전소 안 순번 → 출력 계수(고정 특성)
   * @param commLostMinutes 시작 시각 몇 분 전부터 발전소 전체 통신 두절
   * @param outageMinutes 시작 시각 몇 분 전부터 정전
   * @param inverterCommLostMinutes 인버터 순번 → 시작 시각 몇 분 전부터 통신 두절
   * @param mlpeShaded 그늘진 MLPE 모듈 번호
   */
  public record PlantScenario(
      Double performance,
      Map<Integer, Double> derated,
      Integer commLostMinutes,
      Integer outageMinutes,
      Map<Integer, Integer> inverterCommLostMinutes,
      List<Integer> mlpeShaded) {

    public static final PlantScenario NONE = new PlantScenario(null, null, null, null, null, null);

    public PlantScenario {
      if (derated == null) derated = Map.of();
      if (inverterCommLostMinutes == null) inverterCommLostMinutes = Map.of();
      if (mlpeShaded == null) mlpeShaded = List.of();
    }
  }
}
