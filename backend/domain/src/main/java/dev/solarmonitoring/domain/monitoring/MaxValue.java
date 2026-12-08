package dev.solarmonitoring.domain.monitoring;

import java.time.Instant;

/** 최대값과 처음 발생 시각. 값이 없으면 0과 null */
public record MaxValue(double value, Instant at) {

  public static final MaxValue NONE = new MaxValue(0, null);
}
