package dev.solarmonitoring.domain.alarm;

import java.time.Instant;

/** 관찰 결과로 생긴 알람 발생·해제 */
public sealed interface AlarmEvent {

  record Occurred(Instant at) implements AlarmEvent {}

  record Resolved(Instant occurredAt, Instant at) implements AlarmEvent {}
}
