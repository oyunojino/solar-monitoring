package dev.solarmonitoring.ingest.store;

import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** RTU 통신 로그 저장 (RTU-002). 보관 90일은 DB 보관 정책이 맡는다. */
@Repository
public class RtuLogStore {

  /** result: success, failure, duplicate. 실패면 responseMs가 없다. */
  public record LogRow(
      Instant time, String rtuId, String result, Integer responseMs, String message) {}

  private static final Columns<LogRow> LOG =
      new Columns<LogRow>()
          .time(LogRow::time)
          .text(LogRow::rtuId)
          .text(LogRow::result)
          .int4(LogRow::responseMs)
          .text(LogRow::message);

  private final JdbcTemplate jdbc;

  public RtuLogStore(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public void insert(List<LogRow> rows) {
    if (rows.isEmpty()) return;
    String sql =
        "insert into rtu_log (time, rtu_id, result, response_ms, message) select * from "
            + LOG.unnest();
    jdbc.update(con -> {
      var ps = con.prepareStatement(sql);
      LOG.bind(con, ps, rows);
      return ps;
    });
  }
}
