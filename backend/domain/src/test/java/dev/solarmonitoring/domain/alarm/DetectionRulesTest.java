package dev.solarmonitoring.domain.alarm;

import static dev.solarmonitoring.domain.alarm.DetectionRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.alarm.DetectionRules.Output;
import dev.solarmonitoring.domain.monitoring.GridStatus;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class DetectionRulesTest {

  static final Output A = new Output("INV-1", 40, 100);
  static final Output B = new Output("INV-2", 50, 100);

  @Test
  void 발전_저하는_다른_인버터_평균의_80퍼센트_미만() {
    var plant = List.of(new Output("T", 39.9, 100), B, new Output("INV-3", 50, 100));
    assertThat(isLowGeneration(plant.get(0), plant, 500.0)).isTrue();
    var edge = List.of(new Output("T", 40, 100), B, new Output("INV-3", 50, 100));
    assertThat(isLowGeneration(edge.get(0), edge, 500.0)).isFalse();
  }

  @Test
  void 발전_저하는_정격당_출력으로_비교한다() {
    // 정격 50kW에 20kW = 0.4, 다른 인버터 0.5 → 80%와 같아 저하 아님
    var plant = List.of(new Output("T", 20, 50), B);
    assertThat(isLowGeneration(plant.get(0), plant, 400.0)).isFalse();
  }

  @Test
  void 일사량이_300_미만이거나_비교_대상이_없으면_판정하지_않는다() {
    assertThat(isLowGeneration(A, List.of(A, B), 299.9)).isNull();
    assertThat(isLowGeneration(A, List.of(A, B), null)).isNull();
    assertThat(isLowGeneration(A, List.of(A), 800.0)).isNull();
    var allZero = List.of(new Output("INV-1", 0, 100), new Output("INV-2", 0, 100));
    assertThat(isLowGeneration(allZero.get(0), allZero, 800.0)).isNull();
    var low = new Output("INV-1", 30, 100);
    assertThat(isLowGeneration(low, List.of(low, B), 300.0)).isTrue();
  }

  @Test
  void 저하가_6구간_연속이면_이상이고_판정_못한_구간은_세지_않는다() {
    int c = 0;
    for (int i = 0; i < 5; i++) c = nextLowCount(c, true);
    assertThat(lowGenerationAbnormal(c)).isFalse();
    c = nextLowCount(c, null);
    assertThat(c).isEqualTo(5);
    c = nextLowCount(c, true);
    assertThat(lowGenerationAbnormal(c)).isTrue();
    assertThat(nextLowCount(c, false)).isZero();
  }

  @Test
  void 계통_이상_내용() {
    assertThat(gridDetail(GridStatus.OUTAGE)).isEqualTo("정전 감지");
    assertThat(gridDetail(GridStatus.ABNORMAL_VOLTAGE)).isEqualTo("전압 이상");
    assertThat(gridDetail(GridStatus.NORMAL)).isNull();
  }

  static final Instant NOW = Instant.parse("2026-06-01T03:00:00Z");

  static Instant ago(int minutes) {
    return NOW.minusSeconds(minutes * 60L);
  }

  @Test
  void 통신_두절_시작은_두_번째로_최근에_받은_시각_더하기_15분() {
    assertThat(commLostSince(List.of(ago(1), ago(6)), NOW)).isNull();
    assertThat(commLostSince(List.of(ago(20), ago(25), ago(30)), NOW)).isEqualTo(ago(10));
    // 하나는 15분 안이지만 둘째가 밖: 둘째 + 15분 = 4분 전부터
    assertThat(commLostSince(List.of(ago(3), ago(19)), NOW)).isEqualTo(ago(4));
    assertThat(commLostSince(List.of(ago(40)), NOW)).isEqualTo(ago(40));
    assertThat(commLostSince(List.of(), NOW)).isNull();
  }

  @Test
  void 알람_문구는_가짜_API와_같다() {
    assertThat(message(AlarmType.COMM_LOSS, "INV-03", null)).isEqualTo("INV-03 통신 두절");
    assertThat(message(AlarmType.COMM_LOSS, null, null)).isEqualTo("RTU 통신 두절");
    assertThat(message(AlarmType.GRID_FAULT, null, "정전 감지")).isEqualTo("계통 이상(정전 감지)");
    assertThat(message(AlarmType.LOW_GENERATION, "INV-04", null)).isEqualTo("INV-04 발전 저하");
    assertThat(message(AlarmType.INVERTER_FAULT, "INV-02", null)).isEqualTo("INV-02 인버터 고장");
  }
}
