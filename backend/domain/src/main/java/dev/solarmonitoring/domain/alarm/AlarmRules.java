package dev.solarmonitoring.domain.alarm;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** 알람 발생·해제 규칙 (ALM-001, ALM-004). 수집 서비스가 이 규칙으로 알람을 만든다. */
public final class AlarmRules {

  /** 정상 상태가 이만큼 유지되면 해제한다(자체 설정 값). */
  public static final Duration RESOLVE_AFTER = Duration.ofMinutes(10);

  /** 알람 확인 조치 내용 최대 글자 수 (ALM-002, 자체 설정 값) */
  public static final int MEMO_MAX = 500;

  private AlarmRules() {}

  /** 조치 내용(ALM-002). 앞뒤 공백을 빼고 1~500자면 그 값, 아니면 null */
  public static String ackMemo(String memo) {
    if (memo == null) return null;
    String text = memo.strip();
    return text.isEmpty() || text.length() > MEMO_MAX ? null : text;
  }

  /** 관찰 하나를 반영한 결과. event는 없으면 null */
  public record Observation(AlarmState state, AlarmEvent event) {}

  /**
   * 관찰 하나를 반영한다.
   *
   * <ul>
   *   <li>이상이고 알람이 없으면 발생. 해제 전에는 다시 만들지 않는다.
   *   <li>알람 중 정상이면 정상 시작 시각을 기억하고, 10분 이상 유지되면 해제한다.
   *   <li>알람 중 다시 이상이면 정상 시작 시각을 지운다.
   * </ul>
   */
  public static Observation observe(AlarmState state, boolean abnormal, Instant at) {
    if (state instanceof AlarmState.Active active) {
      if (abnormal) return new Observation(new AlarmState.Active(active.occurredAt(), null), null);
      Instant normalSince = active.normalSince() != null ? active.normalSince() : at;
      if (Duration.between(normalSince, at).compareTo(RESOLVE_AFTER) >= 0) {
        return new Observation(AlarmState.IDLE, new AlarmEvent.Resolved(active.occurredAt(), at));
      }
      return new Observation(new AlarmState.Active(active.occurredAt(), normalSince), null);
    }
    return abnormal
        ? new Observation(new AlarmState.Active(at, null), new AlarmEvent.Occurred(at))
        : new Observation(state, null);
  }

  /** 발생·해제 시각. 해제 전이면 resolvedAt은 null */
  public record Span(Instant occurredAt, Instant resolvedAt) {}

  /** 시간순 관찰(시각, 이상 여부)을 모두 반영해 알람 목록을 만든다. */
  public static List<Span> track(List<Observed> observations) {
    List<Span> spans = new ArrayList<>();
    AlarmState state = AlarmState.IDLE;
    for (Observed o : observations) {
      Observation r = observe(state, o.abnormal(), o.at());
      state = r.state();
      switch (r.event()) {
        case AlarmEvent.Occurred e -> spans.add(new Span(e.at(), null));
        case AlarmEvent.Resolved e -> spans.set(spans.size() - 1, new Span(e.occurredAt(), e.at()));
        case null -> {}
      }
    }
    return spans;
  }

  public record Observed(Instant at, boolean abnormal) {}
}
