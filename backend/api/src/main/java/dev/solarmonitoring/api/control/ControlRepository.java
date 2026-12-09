package dev.solarmonitoring.api.control;

import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** 제어 요청(control_request)과 제어 화면용 계측 조회 */
@Repository
public class ControlRepository {

  /** 발전소에 연결된 인버터. seq는 발전소 안 순번 */
  public record InverterRow(String id, String plantId, int seq, double ratedKw) {
    public String name() {
      return DeviceRules.inverterName(seq);
    }
  }

  /** 운전 추이용 계측. time은 구간 시작 */
  public record OperationRow(
      String deviceId,
      Instant time,
      Instant receivedAt,
      double activeKw,
      double reactiveKvar,
      double dcCurrentA) {}

  /** control_request 한 줄. setting은 JSON 글자(없으면 null) */
  public record RequestRow(
      long id,
      String plantId,
      String deviceId,
      int seq,
      String requestedBy,
      String item,
      String setting,
      String status,
      Instant requestedAt,
      Instant finishedAt) {

    public boolean scan() {
      return ControlItem.IV_SCAN.code().equals(item);
    }

    public String inverterName() {
      return DeviceRules.inverterName(seq);
    }
  }

  static final String REQUEST_SELECT =
      """
      select c.id, c.plant_id, c.device_id, d.plant_seq, c.requested_by, c.item,
        c.setting::text as setting, c.status, c.requested_at, c.finished_at
      from control_request c join device d on d.id = c.device_id
      """;

  static final RowMapper<RequestRow> REQUEST =
      (rs, i) ->
          new RequestRow(
              rs.getLong("id"),
              rs.getString("plant_id"),
              rs.getString("device_id"),
              rs.getInt("plant_seq"),
              rs.getString("requested_by"),
              rs.getString("item"),
              rs.getString("setting"),
              rs.getString("status"),
              instant(rs, "requested_at"),
              instant(rs, "finished_at"));

  private final JdbcTemplate jdbc;

  public ControlRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 발전소에 연결된 인버터(순번순) */
  public List<InverterRow> inverters(String plantId) {
    return jdbc.query(
        """
        select id, plant_id, plant_seq, rated_kw from device
        where type = 'inverter' and plant_id = ? order by plant_seq
        """,
        (rs, i) ->
            new InverterRow(
                rs.getString("id"),
                rs.getString("plant_id"),
                rs.getInt("plant_seq"),
                rs.getDouble("rated_kw")),
        plantId);
  }

  /** 발전소에 연결된 인버터 하나. 없거나 연결되지 않았으면 비어 있다. */
  public Optional<InverterRow> inverter(String deviceId) {
    return jdbc
        .query(
            """
            select id, plant_id, plant_seq, rated_kw from device
            where id = ? and type = 'inverter' and plant_id is not null
            """,
            (rs, i) ->
                new InverterRow(
                    rs.getString("id"),
                    rs.getString("plant_id"),
                    rs.getInt("plant_seq"),
                    rs.getDouble("rated_kw")),
            deviceId)
        .stream()
        .findFirst();
  }

  /** from 이후 구간, now까지 받은 계측(구간 시작순) */
  public Map<String, List<OperationRow>> operations(String plantId, Instant from, Instant now) {
    Map<String, List<OperationRow>> map = new HashMap<>();
    jdbc.query(
        """
        select device_id, time, received_at, active_kw, reactive_kvar, dc_current_a
        from inverter_measurement
        where plant_id = ? and time >= ? and received_at <= ?
        order by time
        """,
        rs -> {
          var row =
              new OperationRow(
                  rs.getString("device_id"),
                  instant(rs, "time"),
                  instant(rs, "received_at"),
                  rs.getDouble("active_kw"),
                  rs.getDouble("reactive_kvar"),
                  rs.getDouble("dc_current_a"));
          map.computeIfAbsent(row.deviceId(), k -> new java.util.ArrayList<>()).add(row);
        },
        plantId,
        Timestamp.from(from),
        Timestamp.from(now));
    return map;
  }

  /** 정지 명령으로 멈춘 인버터: 마지막으로 성공한 기동·정지가 정지인 것 */
  public Set<String> stopped(String plantId) {
    return new HashSet<>(
        jdbc.queryForList(
            """
            select device_id from (
              select distinct on (device_id) device_id, item from control_request
              where plant_id = ? and item in ('inverter_start', 'inverter_stop')
                and status = 'success'
              order by device_id, finished_at desc, id desc
            ) last where item = 'inverter_stop'
            """,
            String.class,
            plantId));
  }

  /** 인버터 하나가 정지 명령 상태인지 */
  public boolean stopped(String plantId, String deviceId) {
    return stopped(plantId).contains(deviceId);
  }

  /** 발전소의 처리 중인 요청(제어·기동정지, IV 스캔 모두) */
  public List<RequestRow> pending(String plantId) {
    return jdbc.query(
        REQUEST_SELECT
            + " where c.plant_id = ? and c.status in ('requested', 'sending', 'waiting', 'running')",
        REQUEST,
        plantId);
  }

  public Optional<RequestRow> request(long id) {
    return jdbc.query(REQUEST_SELECT + " where c.id = ?", REQUEST, id).stream().findFirst();
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    Timestamp t = rs.getTimestamp(column);
    return t == null ? null : t.toInstant();
  }
}
