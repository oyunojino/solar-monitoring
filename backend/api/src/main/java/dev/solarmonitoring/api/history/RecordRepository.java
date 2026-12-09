package dev.solarmonitoring.api.history;

import dev.solarmonitoring.api.history.RecordViews.Alarm;
import dev.solarmonitoring.api.history.RecordViews.AlarmAck;
import dev.solarmonitoring.api.history.RecordViews.BusinessDetail;
import dev.solarmonitoring.api.history.RecordViews.ControlRecord;
import dev.solarmonitoring.api.history.RecordViews.Requester;
import dev.solarmonitoring.api.history.RecordViews.UnreadAlarmCount;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** 알람·제어 이력과 마이페이지 조회 */
@Repository
public class RecordRepository {

  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public RecordRepository(JdbcTemplate jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  /** 조회 조건: 값이 null이면 그 조건을 쓰지 않는다. */
  private static final class Where {
    final StringBuilder sql = new StringBuilder();
    final List<Object> args = new ArrayList<>();

    Where add(String clause, Object value) {
      if (value == null) return this;
      sql.append(" and ").append(clause);
      args.add(value);
      return this;
    }

    Where raw(String clause) {
      sql.append(" and ").append(clause);
      return this;
    }
  }

  /* ---------- 알람 ---------- */

  public record AlarmFilter(
      List<String> plantIds,
      Instant from,
      Instant until,
      String type,
      String level,
      Boolean acknowledged) {}

  private static final String ALARM_SELECT =
      """
      select a.id, a.plant_id, p.name as plant_name, a.type, a.level, d.plant_seq, a.message,
        a.detail, a.occurred_at, a.resolved_at, u.name as ack_name, a.ack_at, a.ack_memo
      from alarm a
      join plant p on p.id = a.plant_id
      left join device d on d.id = a.device_id
      left join app_user u on u.id = a.ack_by
      """;

  private Where alarmWhere(AlarmFilter f) {
    var w =
        new Where()
            .add("a.occurred_at >= ?", ts(f.from()))
            .add("a.occurred_at < ?", ts(f.until()))
            .add("a.type = ?", f.type())
            .add("a.level = ?", f.level());
    if (f.acknowledged() != null)
      w.raw(f.acknowledged() ? "a.ack_at is not null" : "a.ack_at is null");
    return w;
  }

  public long alarmCount(AlarmFilter f) {
    var w = alarmWhere(f);
    return count(
        "select count(*) from alarm a where a.plant_id = any(?)" + w.sql, f.plantIds(), w.args);
  }

  /** 발생 시각 최신순 */
  public List<Alarm> alarms(AlarmFilter f, int offset, int limit) {
    var w = alarmWhere(f);
    return list(
        ALARM_SELECT
            + "where a.plant_id = any(?)"
            + w.sql
            + " order by a.occurred_at desc, a.id desc offset ? limit ?",
        f.plantIds(),
        append(w.args, offset, limit),
        RecordRepository::alarm);
  }

  public Optional<Alarm> alarm(long id) {
    return jdbc.query(ALARM_SELECT + "where a.id = ?", (rs, i) -> alarm(rs), id).stream()
        .findFirst();
  }

  /** 볼 수 있는 발전소에서 afterId보다 뒤에 생긴 알람(ID순, 최대 limit건) */
  public List<Alarm> alarmsAfter(List<String> plantIds, long afterId, int limit) {
    return list(
        ALARM_SELECT + "where a.plant_id = any(?) and a.id > ? order by a.id limit ?",
        plantIds,
        List.of(afterId, limit),
        RecordRepository::alarm);
  }

  /** 아직 확인하지 않은 알람이면 확인을 기록한다. 기록했으면 true */
  public boolean acknowledge(long id, String userId, String memo, Instant at) {
    return jdbc.update(
            "update alarm set ack_by = ?, ack_at = ?, ack_memo = ? where id = ? and ack_at is null",
            userId,
            Timestamp.from(at),
            memo,
            id)
        == 1;
  }

  public UnreadAlarmCount unreadCount(List<String> plantIds) {
    if (plantIds.isEmpty()) return new UnreadAlarmCount(0, 0, 0, 0);
    return jdbc.query(
        con ->
            prepare(
                con,
                """
                select count(*), count(*) filter (where level = 'critical'),
                  count(*) filter (where level = 'warning'), count(*) filter (where level = 'info')
                from alarm where plant_id = any(?) and ack_at is null
                """,
                plantIds,
                List.of()),
        rs -> {
          rs.next();
          return new UnreadAlarmCount(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4));
        });
  }

  private static Alarm alarm(ResultSet rs) throws SQLException {
    int seq = rs.getInt("plant_seq");
    String inverterName = rs.wasNull() ? null : DeviceRules.inverterName(seq);
    Timestamp ackAt = rs.getTimestamp("ack_at");
    return new Alarm(
        String.valueOf(rs.getLong("id")),
        rs.getString("plant_id"),
        rs.getString("plant_name"),
        rs.getString("type"),
        rs.getString("level"),
        inverterName,
        rs.getString("message"),
        rs.getString("detail"),
        rs.getTimestamp("occurred_at").toInstant(),
        ackAt != null,
        ackAt == null
            ? null
            : new AlarmAck(
                rs.getString("ack_name"),
                ackAt.toInstant(),
                rs.getString("ack_memo") == null ? "" : rs.getString("ack_memo")),
        instant(rs.getTimestamp("resolved_at")));
  }

  /* ---------- 제어 ---------- */

  public record ControlFilter(
      List<String> plantIds,
      Instant from,
      Instant until,
      String inverterId,
      String requesterId,
      String result) {}

  private static Where controlWhere(ControlFilter f) {
    return new Where()
        .raw("c.finished_at is not null")
        .add("c.requested_at >= ?", ts(f.from()))
        .add("c.requested_at < ?", ts(f.until()))
        .add("c.device_id = ?", f.inverterId())
        .add("c.requested_by = ?", f.requesterId())
        .add("c.status = ?", f.result());
  }

  public long controlCount(ControlFilter f) {
    var w = controlWhere(f);
    return count(
        "select count(*) from control_request c where c.plant_id = any(?)" + w.sql,
        f.plantIds(),
        w.args);
  }

  /** 끝난 요청, 요청 시각 최신순 */
  public List<ControlRecord> controls(ControlFilter f, int offset, int limit) {
    var w = controlWhere(f);
    return list(
        """
        select c.id, c.requested_at, c.requested_by, u.name as requester_name, c.plant_id,
          p.name as plant_name, c.device_id, d.plant_seq, c.item, c.setting::text as setting,
          c.status
        from control_request c
        join plant p on p.id = c.plant_id
        join app_user u on u.id = c.requested_by
        join device d on d.id = c.device_id
        where c.plant_id = any(?)
        """
            + w.sql
            + " order by c.requested_at desc, c.id desc offset ? limit ?",
        f.plantIds(),
        append(w.args, offset, limit),
        rs -> {
          String setting = rs.getString("setting");
          int seq = rs.getInt("plant_seq");
          return new ControlRecord(
              String.valueOf(rs.getLong("id")),
              rs.getTimestamp("requested_at").toInstant(),
              new Requester(rs.getString("requested_by"), rs.getString("requester_name")),
              rs.getString("plant_id"),
              rs.getString("plant_name"),
              rs.getString("device_id"),
              DeviceRules.inverterName(seq),
              rs.getString("item"),
              setting == null ? null : json.readTree(setting),
              rs.getString("status"));
        });
  }

  /** 발전소들에 제어를 요청한 적이 있는 사용자(이름순) */
  public List<Requester> requesters(List<String> plantIds) {
    return list(
        """
        select u.id, u.name from app_user u
        where exists (
          select 1 from control_request c where c.requested_by = u.id and c.plant_id = any(?))
        order by u.name, u.id
        """,
        plantIds,
        List.of(),
        rs -> new Requester(rs.getString(1), rs.getString(2)));
  }

  /* ---------- 마이페이지 ---------- */

  public record UserRow(String loginId, String name, String role, String phone, String email) {}

  public Optional<UserRow> user(String id) {
    return jdbc
        .query(
            "select login_id, name, role, phone, email from app_user where id = ?",
            (rs, i) ->
                new UserRow(
                    rs.getString(1),
                    rs.getString(2),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getString(5)),
            id)
        .stream()
        .findFirst();
  }

  public Optional<BusinessDetail> business(String id) {
    return jdbc
        .query(
            """
            select id, name, kind, category, registration_no, representative, phone, address, email
            from business where id = ?
            """,
            (rs, i) ->
                new BusinessDetail(
                    rs.getString(1),
                    rs.getString(2),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getString(5),
                    rs.getString(6),
                    rs.getString(7),
                    rs.getString(8),
                    rs.getString(9)),
            id)
        .stream()
        .findFirst();
  }

  /* ---------- 공통 ---------- */

  @FunctionalInterface
  private interface Row<T> {
    T map(ResultSet rs) throws SQLException;
  }

  private <T> List<T> list(String sql, List<String> plantIds, List<Object> args, Row<T> row) {
    if (plantIds.isEmpty()) return List.of();
    return jdbc.query(con -> prepare(con, sql, plantIds, args), (rs, i) -> row.map(rs));
  }

  private long count(String sql, List<String> plantIds, List<Object> args) {
    if (plantIds.isEmpty()) return 0;
    Long n =
        jdbc.query(
            con -> prepare(con, sql, plantIds, args),
            rs -> {
              rs.next();
              return rs.getLong(1);
            });
    return n == null ? 0 : n;
  }

  private static PreparedStatement prepare(
      Connection con, String sql, List<String> plantIds, List<Object> args) throws SQLException {
    var ps = con.prepareStatement(sql);
    ps.setArray(1, con.createArrayOf("text", plantIds.toArray()));
    for (int i = 0; i < args.size(); i++) ps.setObject(i + 2, args.get(i));
    return ps;
  }

  private static List<Object> append(List<Object> args, Object... more) {
    var all = new ArrayList<>(args);
    all.addAll(List.of(more));
    return all;
  }

  private static Timestamp ts(Instant t) {
    return t == null ? null : Timestamp.from(t);
  }

  private static Instant instant(Timestamp t) {
    return t == null ? null : t.toInstant();
  }
}
