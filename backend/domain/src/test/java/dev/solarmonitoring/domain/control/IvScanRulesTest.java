package dev.solarmonitoring.domain.control;

import static dev.solarmonitoring.domain.control.IvScanRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.control.IvScanRules.ActionBlocks;
import dev.solarmonitoring.domain.control.IvScanRules.Condition;
import dev.solarmonitoring.domain.control.IvScanRules.ConditionKey;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** 프론트 domain/control/ivscan.test.ts와 같은 사례 */
class IvScanRulesTest {

  @Test
  void 통신_정상_운전_중_일사량_300_이상() {
    assertThat(conditions(true, 120.0, 612.4))
        .containsExactly(
            new Condition(ConditionKey.COMM, true, "통신 정상 (충족)"),
            new Condition(ConditionKey.RUNNING, true, "운전 중 (충족)"),
            new Condition(ConditionKey.IRRADIANCE, true, "일사량 612 W/m² (300 이상 충족)"));
    assertThat(conditions(true, 0.5, 299.6))
        .extracting(Condition::met, Condition::text)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple(true, "통신 정상 (충족)"),
            org.assertj.core.groups.Tuple.tuple(false, "운전 정지 (불충족)"),
            org.assertj.core.groups.Tuple.tuple(false, "일사량 300 W/m² (300 이상 불충족)"));
  }

  @Test
  void 통신_비정상이면_운전_일사량은_확인_불가() {
    assertThat(conditions(false, null, 700.0))
        .extracting(Condition::text)
        .containsExactly("통신 비정상 (불충족)", "운전 -- (확인 불가)", "일사량 -- (확인 불가)");
    assertThat(isRunning(null)).isNull();
  }

  @Test
  void 운전_중이면_정지와_스캔만_정지_중이면_기동만() {
    var ok = conditions(true, 100.0, 600.0);
    assertThat(actionBlockReasons(true, false, false, ok))
        .isEqualTo(new ActionBlocks("운전 중인 인버터입니다.", null, null));

    var stopped = actionBlockReasons(true, true, false, conditions(true, 0.0, 600.0));
    assertThat(stopped.start()).isNull();
    assertThat(stopped.stop()).isEqualTo("이미 정지한 인버터입니다.");
    assertThat(stopped.scan()).isEqualTo("정지한 인버터는 스캔할 수 없습니다.");

    assertThat(actionBlockReasons(true, false, false, conditions(true, 0.0, 10.0)).scan())
        .isEqualTo("스캔 조건을 충족하지 않습니다: 운전 정지 (불충족), 일사량 10 W/m² (300 이상 불충족)");
  }

  @Test
  void OLD와_처리_중에는_모두_막는다() {
    var ok = conditions(true, 100.0, 600.0);
    var old = actionBlockReasons(false, false, false, ok);
    assertThat(Stream.of(old.start(), old.stop(), old.scan())).allMatch(v -> v.contains("OLD"));
    var busy = actionBlockReasons(true, false, true, ok);
    assertThat(Stream.of(busy.start(), busy.stop(), busy.scan())).allMatch(v -> v.contains("처리 중"));
  }

  @Test
  void 일사량_천_단위는_쉼표로_표시한다() {
    assertThat(conditions(true, 100.0, 1020.0).get(2).text())
        .isEqualTo("일사량 1,020 W/m² (300 이상 충족)");
  }

  @Test
  void 스트링은_인버터마다_12개_발전소_전체_번호를_이어_붙인다() {
    assertThat(IvScanRules.plantStringNo(1, 1)).isEqualTo(1);
    assertThat(IvScanRules.plantStringNo(2, 1)).isEqualTo(13);
    assertThat(IvScanRules.plantStringLabel(IvScanRules.plantStringNo(2, 1))).isEqualTo("S-013");
    assertThat(IvScanRules.plantStringLabel(120)).isEqualTo("S-120");
    assertThat(IvScanRules.stringLabel(3)).isEqualTo("스트링 3");
  }
}
