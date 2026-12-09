package dev.solarmonitoring.ingest.pipeline;

import dev.solarmonitoring.domain.Kst;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 시작할 때 일별 통계가 비어 있는 지난 날짜를 기억해 둔다. 저장된 마지막 통계 다음 날(없으면 가장 이른 계측)부터 전날까지를 소비가 따라잡은 뒤 계산한다. 서비스가 꺼져
 * 있던 사이 넘어간 날짜도 이렇게 채운다.
 */
@Component
public class DayStatsBootstrap {

  private static final Logger log = LoggerFactory.getLogger(DayStatsBootstrap.class);

  private final JdbcTemplate jdbc;
  private final BackfillTracker tracker;
  private final Clock clock;

  public DayStatsBootstrap(JdbcTemplate jdbc, BackfillTracker tracker, Clock clock) {
    this.jdbc = jdbc;
    this.tracker = tracker;
    this.clock = clock;
  }

  @EventListener(ApplicationReadyEvent.class)
  public void markMissingDays() {
    Timestamp from =
        jdbc.queryForObject(
            """
            select coalesce(
              (select (max(day) + 1)::timestamp at time zone 'Asia/Seoul' from plant_day_stat),
              (select min(time) from inverter_measurement))
            """,
            Timestamp.class);
    if (from == null) return;
    Instant todayStart =
        clock.instant().atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
    if (from.toInstant().isBefore(todayStart)) {
      tracker.recordPastDay(from.toInstant());
      log.info("일별 통계를 채울 날짜: {}부터", from.toInstant().atZone(Kst.ZONE).toLocalDate());
    }
  }
}
