package dev.solarmonitoring.simulator.model;

import dev.solarmonitoring.domain.control.ControlReply.IvPoint;
import dev.solarmonitoring.domain.control.ControlReply.IvString;
import dev.solarmonitoring.domain.control.IvScanRules;
import java.util.ArrayList;
import java.util.List;

/**
 * 가상 IV 스캔 곡선 (IVS-006~008). 가짜 API(mocks/data/ivscans.ts)와 같은 식이다. 스트링마다 모듈 20장 직렬(Voc ≈ 41.2 V ×
 * 20), 단락전류는 일사량에 비례한다. 일부 인버터는 전류가 낮은 스트링이 하나 있다(판정하지 않고 곡선으로만 보인다).
 */
public final class IvCurve {

  static final int MODULES_PER_STRING = 20;
  static final double VOC_PER_MODULE = 41.2;
  static final double ISC_STC = 10.9;

  private IvCurve() {}

  /** 전류가 낮게 나오는 스트링 번호. 없으면 null */
  public static Integer weakString(String modelId) {
    int h = Rng.hashOf(modelId);
    return h % 3 == 0 ? (h % IvScanRules.STRINGS_PER_INVERTER) + 1 : null;
  }

  /** 경험식 IV 곡선: I = Isc × (1 − C1 × (exp(V / (C2 × Voc)) − 1)) */
  public static List<IvPoint> curve(double isc, double voc) {
    int n = IvScanRules.POINTS_PER_SCAN;
    List<IvPoint> points = new ArrayList<>(n);
    if (!(isc > 0) || !(voc > 0)) {
      for (int k = 0; k < n; k++) points.add(new IvPoint(voc * k / (n - 1), 0));
      return points;
    }
    double vmp = 0.82 * voc;
    double imp = 0.94 * isc;
    double c2 = (vmp / voc - 1) / Math.log(1 - imp / isc);
    double c1 = (1 - imp / isc) * Math.exp(-vmp / (c2 * voc));
    for (int k = 0; k < n; k++) {
      double v = voc * k / (n - 1);
      double i = Math.max(0, isc * (1 - c1 * (Math.exp(v / (c2 * voc)) - 1)));
      points.add(new IvPoint(v, k == n - 1 ? 0 : i));
    }
    return points;
  }

  /** 인버터 하나의 스캔 결과(스트링 12개) */
  public static List<IvString> strings(PlantSpec.InverterSpec inv, double irradianceWm2) {
    double g = Math.max(irradianceWm2, 0);
    Integer weak = weakString(inv.modelId());
    List<IvString> list = new ArrayList<>();
    for (int s = 1; s <= IvScanRules.STRINGS_PER_INVERTER; s++) {
      int h = Rng.hashOf(inv.modelId() + "-s" + s);
      double spread = 1 + (Rng.mix(h, 1, 7) - 0.5) * 0.04;
      double isc = ISC_STC * (g / 1000) * spread * (weak != null && weak == s ? 0.78 : 1);
      double voc =
          VOC_PER_MODULE
              * MODULES_PER_STRING
              * (1 + (Rng.mix(h, 2, 7) - 0.5) * 0.01)
              * (g > 0 ? 1 : 0);
      list.add(new IvString(s, IvScanRules.plantStringNo(inv.seq(), s), curve(isc, voc)));
    }
    return list;
  }
}
