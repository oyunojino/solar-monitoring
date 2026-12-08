package dev.solarmonitoring.domain.monitoring;

import java.time.Instant;

/** 시각이 있는 값 */
public record TimedValue(Instant at, double value) {}
