package dev.solarmonitoring.api.alarm;

import dev.solarmonitoring.api.history.RecordRepository;
import dev.solarmonitoring.api.history.RecordViews.Alarm;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 실시간 알람 연결 (ALM-004). 연결마다 볼 수 있는 발전소를 기억해 두고, 새 알람을 그 발전소를 볼 수 있는 연결에만 보낸다. 연결은 액세스 토큰이 만료될 때
 * 닫는다. 화면은 토큰을 갱신해 다시 연결한다.
 */
@Component
public class AlarmStreamHub {

  private static final Logger log = LoggerFactory.getLogger(AlarmStreamHub.class);

  /** 끊겼을 때 다시 연결하기 전 기다리는 시간 */
  static final long RETRY_MS = 3000;

  /** 다시 연결할 때 보내 주는 놓친 알람 최대 건수 */
  static final int REPLAY_MAX = 100;

  /** 연결 유지용 주석 간격 */
  static final long HEARTBEAT_MS = 25_000;

  private record Subscriber(SseEmitter emitter, Set<String> plantIds) {}

  private final List<Subscriber> subscribers = new CopyOnWriteArrayList<>();
  private final RecordRepository repo;
  private final Clock clock;

  public AlarmStreamHub(RecordRepository repo, Clock clock) {
    this.repo = repo;
    this.clock = clock;
  }

  /**
   * 연결을 연다. lastEventId가 있으면 그 뒤에 생긴 알람(볼 수 있는 발전소, 최대 100건)을 먼저 보낸다.
   *
   * @param expiresAt 액세스 토큰 만료 시각. 이때 연결을 닫는다.
   */
  public SseEmitter open(List<String> plantIds, Long lastEventId, Instant expiresAt) {
    long timeout = Math.max(1, Duration.between(clock.instant(), expiresAt).toMillis());
    var emitter = new SseEmitter(timeout);
    var sub = new Subscriber(emitter, Set.copyOf(plantIds));
    emitter.onCompletion(() -> subscribers.remove(sub));
    emitter.onTimeout(() -> {
      subscribers.remove(sub);
      emitter.complete();
    });
    emitter.onError(e -> subscribers.remove(sub));
    try {
      emitter.send(SseEmitter.event().reconnectTime(RETRY_MS).comment("connected"));
      if (lastEventId != null && !plantIds.isEmpty()) {
        for (Alarm a : repo.alarmsAfter(plantIds, lastEventId, REPLAY_MAX)) send(emitter, a);
      }
    } catch (IOException | IllegalStateException e) {
      emitter.completeWithError(e);
      return emitter;
    }
    subscribers.add(sub);
    return emitter;
  }

  /** 새로 생긴 알람을 볼 수 있는 연결에 보낸다. */
  public void publish(long alarmId) {
    if (subscribers.isEmpty()) return;
    var alarm = repo.alarm(alarmId).orElse(null);
    if (alarm == null) return;
    for (Subscriber s : subscribers) {
      if (!s.plantIds().contains(alarm.plantId())) continue;
      try {
        send(s.emitter(), alarm);
      } catch (IOException | IllegalStateException e) {
        drop(s);
      }
    }
  }

  @Scheduled(fixedRate = HEARTBEAT_MS, initialDelay = HEARTBEAT_MS)
  void heartbeat() {
    for (Subscriber s : subscribers) {
      try {
        s.emitter().send(SseEmitter.event().comment("ping"));
      } catch (IOException | IllegalStateException e) {
        drop(s);
      }
    }
  }

  int size() {
    return subscribers.size();
  }

  private void drop(Subscriber s) {
    subscribers.remove(s);
    try {
      s.emitter().complete();
    } catch (IllegalStateException e) {
      log.debug("이미 닫힌 연결: {}", e.getMessage());
    }
  }

  private static void send(SseEmitter emitter, Alarm alarm) throws IOException {
    emitter.send(
        SseEmitter.event().id(alarm.id()).name("alarm").data(alarm, MediaType.APPLICATION_JSON));
  }
}
