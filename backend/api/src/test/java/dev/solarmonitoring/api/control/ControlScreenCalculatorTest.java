package dev.solarmonitoring.api.control;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.control.ControlRepository.InverterRow;
import dev.solarmonitoring.api.control.ControlRepository.OperationRow;
import dev.solarmonitoring.api.monitoring.MonitoringViews.InverterRealtime;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class ControlScreenCalculatorTest {

  static final Instant LAST = Instant.parse("2026-06-01T03:00:00Z"); // 마지막 구간 시작
  static final InverterRow INV = new InverterRow("INV-001", "p-a", 1, 125);

  static InverterRealtime realtime(String comm) {
    return new InverterRealtime(
        "INV-001",
        "INV-01",
        "normal",
        comm,
        null,
        null,
        null,
        null,
        null,
        null,
        LAST.plusSeconds(312));
  }

  /** 마지막 구간부터 5분 간격으로 count개(오래된 것부터) */
  static List<OperationRow> rows(int count) {
    List<OperationRow> list = new ArrayList<>();
    for (int i = count - 1; i >= 0; i--) {
      Instant t = LAST.minusSeconds(300L * i);
      list.add(new OperationRow("INV-001", t, t.plusSeconds(312), 90, -43.6, 140));
    }
    return list;
  }

  @Test
  void 추이는_마지막_구간부터_60분_전까지_13점_시각은_구간_끝() {
    var s = ControlScreenCalculator.inverter(INV, realtime("normal"), rows(20), false, null, null);
    assertThat(s.trend()).hasSize(13);
    assertThat(s.trend().getFirst().at()).isEqualTo(LAST.minusSeconds(3600).plusSeconds(300));
    assertThat(s.trend().getLast().at()).isEqualTo(LAST.plusSeconds(300));
    assertThat(s.activeKw()).isEqualTo(90);
    assertThat(s.reactiveKvar()).isEqualTo(-43.6);
    assertThat(s.powerFactor()).isBetween(0.899, 0.901);
    assertThat(s.dcCurrentA()).isEqualTo(140);
    assertThat(s.ratedKw()).isEqualTo(125);
    assertThat(s.name()).isEqualTo("INV-01");
  }

  @Test
  void 통신_비정상이면_계측값_없이_빈_추이() {
    var s = ControlScreenCalculator.inverter(INV, realtime("abnormal"), rows(5), true, null, null);
    assertThat(s.activeKw()).isNull();
    assertThat(s.reactiveKvar()).isNull();
    assertThat(s.powerFactor()).isNull();
    assertThat(s.dcCurrentA()).isNull();
    assertThat(s.trend()).isEmpty();
    assertThat(s.stopped()).isTrue();
    assertThat(s.lastReceivedAt()).isEqualTo(LAST.plusSeconds(312));
  }

  @Test
  void 출력이_0이면_역률은_null() {
    var zero = List.of(new OperationRow("INV-001", LAST, LAST.plusSeconds(312), 0, 0, 0));
    var s = ControlScreenCalculator.inverter(INV, realtime("normal"), zero, false, null, null);
    assertThat(s.activeKw()).isZero();
    assertThat(s.powerFactor()).isNull();
    assertThat(s.trend().getFirst().powerFactor()).isNull();
  }
}
