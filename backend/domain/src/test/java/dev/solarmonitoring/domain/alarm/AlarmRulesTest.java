package dev.solarmonitoring.domain.alarm;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.KstTimes;
import dev.solarmonitoring.domain.alarm.AlarmRules.Observed;
import dev.solarmonitoring.domain.alarm.AlarmRules.Span;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 프론트 domain/monitoring/alarm.test.ts와 같은 사례 (ALM-001, ALM-004) */
class AlarmRulesTest {

  static Instant t(int minute) {
    return KstTimes.kst(2026, 12, 3, 10, 0, 0).plusSeconds(minute * 60L);
  }

  /** 5분 간격 관찰. "x"는 이상, "."은 정상 */
  static List<Observed> series(String pattern) {
    List<Observed> list = new ArrayList<>();
    for (int i = 0; i < pattern.length(); i++) {
      list.add(new Observed(t(i * 5), pattern.charAt(i) == 'x'));
    }
    return list;
  }

  @Test
  void 이상이_되면_발생하고_해제_전에는_중복_생성하지_않는다() {
    assertThat(AlarmRules.track(series("..xxxx"))).containsExactly(new Span(t(10), null));
  }

  @Test
  void 정상_상태가_10분_유지되면_해제한다() {
    // 10:05 이상, 10:10 정상 시작, 10:20에 10분 유지
    assertThat(AlarmRules.track(series(".x...."))).containsExactly(new Span(t(5), t(20)));
  }

  @Test
  void 십분이_되기_전에_다시_이상이면_해제하지_않고_같은_알람을_유지한다() {
    assertThat(AlarmRules.track(series("x.x..x"))).containsExactly(new Span(t(0), null));
  }

  @Test
  void 해제된_뒤_다시_이상이면_새_알람() {
    assertThat(AlarmRules.track(series("x...x")))
        .containsExactly(new Span(t(0), t(15)), new Span(t(20), null));
  }

  @Test
  void 관찰_간격이_길어도_정상_시작부터_10분이_지나면_해제() {
    var r1 = AlarmRules.observe(AlarmState.IDLE, true, t(0));
    var r2 = AlarmRules.observe(r1.state(), false, t(1));
    assertThat(r2.event()).isNull();
    var r3 = AlarmRules.observe(r2.state(), false, t(30));
    assertThat(r3.event()).isEqualTo(new AlarmEvent.Resolved(t(0), t(30)));
  }

  @Test
  void 정상_9분_59초면_아직_해제하지_않는다() {
    var r1 = AlarmRules.observe(AlarmState.IDLE, true, t(0));
    var r2 = AlarmRules.observe(r1.state(), false, t(5));
    var r3 = AlarmRules.observe(r2.state(), false, t(14).plusSeconds(59));
    assertThat(r3.event()).isNull();
  }

  @Test
  void 유형별_등급() {
    assertThat(AlarmType.GRID_FAULT.level()).isEqualTo(AlarmLevel.CRITICAL);
    assertThat(AlarmType.INVERTER_FAULT.level()).isEqualTo(AlarmLevel.CRITICAL);
    assertThat(AlarmType.COMM_LOSS.level()).isEqualTo(AlarmLevel.WARNING);
    assertThat(AlarmType.LOW_GENERATION.level()).isEqualTo(AlarmLevel.INFO);
  }

  @Test
  void 조치_내용은_앞뒤_공백을_빼고_1자에서_500자() {
    assertThat(AlarmRules.ackMemo("  현장 확인 후 재가동  ")).isEqualTo("현장 확인 후 재가동");
    assertThat(AlarmRules.ackMemo("가".repeat(500))).hasSize(500);
    assertThat(AlarmRules.ackMemo(" " + "가".repeat(500) + " ")).hasSize(500);
    assertThat(AlarmRules.ackMemo("가".repeat(501))).isNull();
    assertThat(AlarmRules.ackMemo("   ")).isNull();
    assertThat(AlarmRules.ackMemo("")).isNull();
    assertThat(AlarmRules.ackMemo(null)).isNull();
  }
}
