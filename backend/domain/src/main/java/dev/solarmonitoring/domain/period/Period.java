package dev.solarmonitoring.domain.period;

import java.time.Instant;

/** 조회 기간. key는 일간 "2026-12-03", 월간 "2026-12", 년간 "2026". end는 포함하지 않는다. 경계는 한국 시간 0시다. */
public record Period(PeriodUnit unit, String key, Instant start, Instant end) {}
