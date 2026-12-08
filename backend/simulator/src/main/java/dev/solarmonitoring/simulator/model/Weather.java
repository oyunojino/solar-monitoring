package dev.solarmonitoring.simulator.model;

/** 날씨 상태. 고정할 때 쓰는 계수는 가짜 데이터 날씨 구간의 가운데 값이다. */
public enum Weather {
  CLEAR("맑음", 0.96, 10),
  CLOUDY("구름많음", 0.85, 20),
  OVERCAST("흐림", 0.68, 40),
  RAIN("비", 0.38, 70);

  private final String label;
  private final double fixedFactor;
  private final int precipitationProbability;

  Weather(String label, double fixedFactor, int precipitationProbability) {
    this.label = label;
    this.fixedFactor = fixedFactor;
    this.precipitationProbability = precipitationProbability;
  }

  /** DB·API 값("맑음") */
  public String label() {
    return label;
  }

  public double fixedFactor() {
    return fixedFactor;
  }

  public int precipitationProbability() {
    return precipitationProbability;
  }

  /** "맑음" → CLEAR. "auto"나 모르는 값이면 null */
  public static Weather fromLabel(String label) {
    for (Weather w : values()) if (w.label.equals(label)) return w;
    return null;
  }
}
