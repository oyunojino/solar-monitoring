package dev.solarmonitoring.ingest.pipeline;

import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.telemetry.TelemetryReport;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.apache.kafka.clients.consumer.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * telemetry 토픽을 묶음으로 읽는다. 묶음을 처리한 뒤 맡은 파티션의 남은 메시지가 없으면(따라잡음) 통신 판정을 켜고, 과거 구간의 연속 집계를 따로 된 스레드에서
 * 갱신한다(오래 걸려도 읽기를 막지 않게).
 */
@Component
public class TelemetryListener {

  private static final Logger log = LoggerFactory.getLogger(TelemetryListener.class);

  private final TelemetryProcessor processor;
  private final CatchUp catchUp;
  private final BackfillTracker backfill;
  private final AggregateRefresher refresher;
  private final Clock clock;
  private final ExecutorService refreshThread =
      Executors.newSingleThreadExecutor(Thread.ofPlatform().name("aggregate-refresh").factory());
  private final AtomicBoolean refreshing = new AtomicBoolean();

  public TelemetryListener(
      TelemetryProcessor processor,
      CatchUp catchUp,
      BackfillTracker backfill,
      AggregateRefresher refresher,
      Clock clock) {
    this.clock = clock;
    this.processor = processor;
    this.catchUp = catchUp;
    this.backfill = backfill;
    this.refresher = refresher;
  }

  @KafkaListener(
      id = "telemetry",
      idIsGroup = false,
      topics = TelemetryReport.TOPIC,
      batch = "true")
  public void onBatch(List<TelemetryReport> reports, Consumer<?, ?> consumer) {
    List<TelemetryReport> valid = reports.stream().filter(Objects::nonNull).toList();
    if (valid.size() < reports.size()) {
      log.warn("읽을 수 없는 보고 {}건을 건너뜀", reports.size() - valid.size());
    }
    if (!valid.isEmpty()) processor.process(valid);
    if (caughtUp(consumer)) onCaughtUp();
  }

  /** 맡은 파티션 모두 남은 메시지가 0이면 따라잡음. 모르면(아직 가져온 적 없음) 아님 */
  static boolean caughtUp(Consumer<?, ?> consumer) {
    var assigned = consumer.assignment();
    if (assigned.isEmpty()) return false;
    for (var tp : assigned) {
      var lag = consumer.currentLag(tp);
      if (lag.isEmpty() || lag.getAsLong() > 0) return false;
    }
    return true;
  }

  void onCaughtUp() {
    if (!catchUp.caughtUp()) log.info("밀린 보고를 모두 읽음. 통신 판정을 시작한다.");
    catchUp.markCaughtUp();
    if (backfill.peek() == null && backfill.peekPastDay() == null) return;
    if (!refreshing.compareAndSet(false, true)) return;
    refreshThread.execute(() -> {
      try {
        Instant from = backfill.take();
        if (from != null) refresher.refresh(from);
      } catch (RuntimeException e) {
        log.warn("연속 집계 갱신 실패: {}", e.getMessage());
      }
      Instant statsFrom = backfill.takePastDay();
      try {
        if (statsFrom != null)
          refresher.refreshDayStats(statsFrom, clock.instant().atZone(Kst.ZONE).toLocalDate());
      } catch (RuntimeException e) {
        // 다음에 다시 계산하도록 되돌린다.
        backfill.recordPastDay(statsFrom);
        log.warn("일별 통계 갱신 실패: {}", e.getMessage());
      } finally {
        refreshing.set(false);
      }
    });
  }
}
