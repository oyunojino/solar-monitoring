package dev.solarmonitoring.domain.alarm;

import java.time.Instant;

/** 대상(발전소 또는 인버터)과 유형 하나의 알람 상태 */
public sealed interface AlarmState {

  Idle IDLE = new Idle();

  /** 알람 없음 */
  record Idle() implements AlarmState {}

  /** 알람 중. normalSince: 정상으로 돌아온 시각(아직 이상이면 null) */
  record Active(Instant occurredAt, Instant normalSince) implements AlarmState {}
}
