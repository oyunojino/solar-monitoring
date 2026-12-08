package dev.solarmonitoring.domain.mlpe;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** MLPE 정보 규칙 (MLPE-001 ~ 007). 저발전: 같은 구역 평균의 70% 미만(MLPE-007). 실시간은 현재 출력, 이력은 기간 발전량으로 판정한다. */
public final class MlpeRules {

  /** 저발전 기준: 구역 평균의 70% 미만 */
  public static final double LOW_MODULE_RATIO = 0.7;

  private MlpeRules() {}

  /** 모듈 하나의 판정 대상 값(출력 또는 발전량) */
  public record ModuleValue(String id, String zoneId, double value) {}

  /** 구역별 평균 */
  public static Map<String, Double> zoneAverages(Collection<ModuleValue> values) {
    Map<String, double[]> sums = new LinkedHashMap<>();
    for (ModuleValue v : values) {
      double[] s = sums.computeIfAbsent(v.zoneId(), k -> new double[2]);
      s[0] += v.value();
      s[1] += 1;
    }
    Map<String, Double> avg = new LinkedHashMap<>();
    sums.forEach((k, s) -> avg.put(k, s[0] / s[1]));
    return avg;
  }

  /** 저발전 모듈 id(입력 순서). 구역 평균이 0이면(밤, 발전 없음) 그 구역은 판정하지 않는다. */
  public static Set<String> lowModules(Collection<ModuleValue> values) {
    Map<String, Double> avg = zoneAverages(values);
    Set<String> low = new LinkedHashSet<>();
    for (ModuleValue v : values) {
      double a = avg.getOrDefault(v.zoneId(), 0.0);
      if (a > 0 && v.value() < a * LOW_MODULE_RATIO) low.add(v.id());
    }
    return low;
  }

  /** 최고 모듈(같은 값이면 앞 모듈). 모두 0이면 null */
  public static ModuleValue topModule(Collection<ModuleValue> values) {
    ModuleValue best = null;
    for (ModuleValue v : values) {
      if (v.value() > 0 && (best == null || v.value() > best.value())) best = v;
    }
    return best;
  }

  /** 발전량(MLPE-003): 계측 출력(W)의 시간 적분. 계측 간격(분)마다 출력 × 시간 */
  public static double integrateEnergyKwh(Collection<Double> powersW, double intervalMin) {
    double wh = 0;
    for (double w : powersW) wh += w * intervalMin / 60;
    return wh / 1000;
  }

  /** 실발전량(MLPE-003): 계측 누적 전력량(Wh)의 구간 차이 */
  public static double meterDeltaKwh(double startWh, double endWh) {
    return Math.max(0, endWh - startWh) / 1000;
  }

  /** 정격 대비 현재 출력 % (MLPE-005) */
  public static double percentOfRated(double powerW, double ratedW) {
    return ratedW > 0 ? powerW / ratedW * 100 : 0;
  }

  /** "M01" */
  public static String moduleName(int no) {
    return String.format("M%02d", no);
  }
}
