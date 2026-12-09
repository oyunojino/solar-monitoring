package dev.solarmonitoring.simulator.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.solarmonitoring.domain.control.ControlReply.IvPoint;
import java.util.List;
import org.junit.jupiter.api.Test;

class IvCurveTest {

  @Test
  void 곡선은_21점_0V에서_단락전류_개방전압에서_0() {
    List<IvPoint> c = IvCurve.curve(10, 800);
    assertThat(c).hasSize(21);
    assertThat(c.getFirst().v()).isZero();
    assertThat(c.getFirst().i()).isCloseTo(10, within(1e-9));
    assertThat(c.getLast().v()).isCloseTo(800, within(1e-9));
    assertThat(c.getLast().i()).isZero();
    // 전류는 전압이 오를수록 줄어든다.
    for (int k = 1; k < c.size(); k++)
      assertThat(c.get(k).i()).isLessThanOrEqualTo(c.get(k - 1).i());
    // 무릎: 0.8 Voc(16번째 점)까지는 단락전류에 가깝고 그 뒤 급히 떨어진다.
    assertThat(c.get(16).i()).isBetween(9.0, 10.0);
    assertThat(c.get(19).i()).isLessThan(c.get(16).i() * 0.7);
  }

  @Test
  void 인버터마다_스트링_12개_발전소_전체_번호를_잇는다() {
    var inv = PlantSpec.InverterSpec.of("p-haessal1", "INV-002", 2, 99.8, null, null);
    var strings = IvCurve.strings(inv, 800);
    assertThat(strings).hasSize(12);
    assertThat(strings.getFirst().stringNo()).isEqualTo(1);
    assertThat(strings.getFirst().plantStringNo()).isEqualTo(13);
    assertThat(strings.getLast().plantStringNo()).isEqualTo(24);
    double isc = strings.getFirst().points().getFirst().i();
    assertThat(isc).isCloseTo(10.9 * 0.8, within(10.9 * 0.8 * 0.03));
    double voc = strings.getFirst().points().getLast().v();
    assertThat(voc).isCloseTo(41.2 * 20, within(41.2 * 20 * 0.006));
  }

  @Test
  void 단락전류는_일사량에_비례하고_약한_스트링은_낮다() {
    var inv = PlantSpec.InverterSpec.of("p-test", "INV-001", 1, 100, null, null);
    double at400 = IvCurve.strings(inv, 400).get(2).points().getFirst().i();
    double at800 = IvCurve.strings(inv, 800).get(2).points().getFirst().i();
    assertThat(at800).isCloseTo(at400 * 2, within(1e-9));
    // 해시가 3의 배수인 인버터에 약한 스트링 하나
    String weakModel = null;
    for (int n = 1; n < 50 && weakModel == null; n++) {
      if (IvCurve.weakString("p-test-inv" + n) != null) weakModel = "p-test-inv" + n;
    }
    assertThat(weakModel).isNotNull();
    int seq = Integer.parseInt(weakModel.substring("p-test-inv".length()));
    var weakInv = PlantSpec.InverterSpec.of("p-test", "INV-X", seq, 100, null, null);
    int weak = IvCurve.weakString(weakModel);
    var s = IvCurve.strings(weakInv, 1000);
    double weakIsc = s.get(weak - 1).points().getFirst().i();
    double other = s.get(weak % 12).points().getFirst().i();
    assertThat(weakIsc / other).isBetween(0.7, 0.85);
  }
}
