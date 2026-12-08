package dev.solarmonitoring.ingest.pipeline;

import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.alarm.DetectionRules;
import dev.solarmonitoring.domain.telemetry.ReceiveRules;
import dev.solarmonitoring.ingest.alarm.AlarmService;
import dev.solarmonitoring.ingest.live.LiveStore;
import dev.solarmonitoring.ingest.reference.ReferenceCache;
import dev.solarmonitoring.ingest.store.RtuLogStore;
import dev.solarmonitoring.ingest.store.RtuLogStore.LogRow;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 통신 판정(MON-007, ALM-001). 보고가 오지 않는 것은 메시지로 알 수 없으므로 1분마다 Redis 수신 기록을 본다.
 *
 * <ul>
 *   <li>RTU 수신이 15분 안 2회 미만이면 발전소 통신 두절("RTU 통신 두절"). 이때는 인버터별 알람을 따로 내지 않는다.
 *   <li>RTU는 정상인데 인버터 계측이 빠지면 그 인버터 통신 두절
 *   <li>구간 끝 + 1분까지 보고가 없으면 RTU 로그에 응답 없음
 * </ul>
 */
@Component
public class CommMonitor {

  private static final Logger log = LoggerFactory.getLogger(CommMonitor.class);
  static final Duration INTERVAL = Duration.ofMinutes(5);

  private final ReferenceCache refs;
  private final LiveStore live;
  private final AlarmService alarms;
  private final RtuLogStore logs;
  private final CatchUp catchUp;
  private final Clock clock;

  public CommMonitor(
      ReferenceCache refs,
      LiveStore live,
      AlarmService alarms,
      RtuLogStore logs,
      CatchUp catchUp,
      Clock clock) {
    this.refs = refs;
    this.live = live;
    this.alarms = alarms;
    this.logs = logs;
    this.catchUp = catchUp;
    this.clock = clock;
  }

  @Scheduled(
      fixedDelayString = "${ingest.comm-check:1m}",
      initialDelayString = "${ingest.comm-check:1m}")
  void scheduled() {
    if (!catchUp.caughtUp()) return;
    try {
      check();
    } catch (RuntimeException e) {
      log.warn("통신 판정 실패: {}", e.getMessage());
    }
  }

  public void check() {
    Instant now = clock.instant();
    List<LogRow> failures = new ArrayList<>();
    for (var plant : refs.plants()) {
      if (plant.rtuId() == null) continue;
      var rtuTimes = live.receivedTimes(LiveStore.rtuReceivedKey(plant.rtuId()));
      if (rtuTimes.isEmpty()) continue; // 받은 적 없음
      Instant lost = DetectionRules.commLostSince(rtuTimes, now);
      alarms.observe(
          plant.id(), null, AlarmType.COMM_LOSS, lost != null, lost != null ? lost : now, null);
      if (lost == null) {
        for (var inv : plant.inverters()) {
          var times = live.receivedTimes(LiveStore.deviceReceivedKey(inv.id()));
          if (times.isEmpty()) continue;
          Instant invLost = DetectionRules.commLostSince(times, now);
          alarms.observe(
              plant.id(),
              inv.id(),
              AlarmType.COMM_LOSS,
              invLost != null,
              invLost != null ? invLost : now,
              null);
        }
      }
      failures.addAll(noResponses(plant.rtuId(), now));
    }
    logs.insert(failures);
  }

  /** 마지막 구간 뒤로 응답 시한이 지난 구간마다 응답 없음 로그 */
  private List<LogRow> noResponses(String rtuId, Instant now) {
    List<LogRow> rows = new ArrayList<>();
    Instant last = live.lastSlot(rtuId);
    if (last == null) return rows;
    Instant oldest = now.minus(ReceiveRules.LOG_RETENTION);
    if (last.isBefore(oldest)) last = oldest;
    Instant next = last.plus(INTERVAL);
    while (!ReceiveRules.noResponseAt(next).isAfter(now)) {
      rows.add(
          new LogRow(
              ReceiveRules.noResponseAt(next),
              rtuId,
              "failure",
              null,
              ReceiveRules.MSG_NO_RESPONSE));
      last = next;
      next = next.plus(INTERVAL);
    }
    if (!rows.isEmpty()) live.advanceLastSlot(rtuId, last);
    return rows;
  }
}
