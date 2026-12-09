package dev.solarmonitoring.api.control;

import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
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

  /** 인버터 행을 잠근다(같은 인버터의 요청을 하나씩 처리). 트랜잭션 안에서 쓴다. */
  public void lockInverter(String deviceId) {
    jdbc.queryForList("select id from device where id = ? for update", String.class, deviceId);
  }

  /** 인버터에 처리 중인 요청(제어·기동정지·IV 스캔 중 하나라도)이 있는지 */
  public boolean busy(String deviceId) {
    Boolean b =
        jdbc.queryForObject(
            """
            select exists (select 1 from control_request where device_id = ?
              and status in ('requested', 'sending', 'waiting', 'running'))
            """,
            Boolean.class,
            deviceId);
    return Boolean.TRUE.equals(b);
  }

  /** 요청을 남긴다. 제어·기동정지는 requested, IV 스캔은 waiting으로 시작한다. */
  public RequestRow insert(
      String plantId, String deviceId, String userId, String item, String settingJson, Instant at) {
    String status = ControlItem.IV_SCAN.code().equals(item) ? "waiting" : "requested";
    Long id =
        jdbc.queryForObject(
            """
            insert into control_request (plant_id, device_id, requested_by, item, setting, status,
              requested_at)
            values (?, ?, ?, ?, ?::jsonb, ?, ?) returning id
            """,
            Long.class,
            plantId,
            deviceId,
            userId,
            item,
            settingJson,
            status,
            Timestamp.from(at));
    return request(id).orElseThrow();
  }

  /** 명령을 보냈다: requested → sending */
  public void markSending(long id) {
    jdbc.update(
        "update control_request set status = 'sending' where id = ? and status = 'requested'", id);
  }

  /**
   * 제어·기동정지 결과(success, failure). 처리 중이고 시간초과 전(requested_at이 notBefore 이후)일 때만 기록한다.
   *
   * @return 기록했으면 true
   */
  public boolean finishControl(long id, String status, Instant at, Instant notBefore) {
    return jdbc.update(
            """
            update control_request set status = ?, finished_at = ?
            where id = ? and item <> 'iv_scan' and status in ('requested', 'sending')
              and requested_at > ?
            """,
            status,
            Timestamp.from(at),
            id,
            Timestamp.from(notBefore))
        == 1;
  }

  /** IV 스캔 진행 시작: waiting → running */
  public void scanRunning(long id, Instant notBefore) {
    jdbc.update(
        """
        update control_request set status = 'running'
        where id = ? and item = 'iv_scan' and status = 'waiting' and requested_at > ?
        """,
        id,
        Timestamp.from(notBefore));
  }

  /** IV 스캔 결과(completed, failure). 진행 중이고 제한시간 전일 때만 기록한다. */
  public boolean finishScan(long id, String status, Instant at, Instant notBefore) {
    return jdbc.update(
            """
            update control_request set status = ?, finished_at = ?
            where id = ? and item = 'iv_scan' and status in ('waiting', 'running')
              and requested_at > ?
            """,
            status,
            Timestamp.from(at),
            id,
            Timestamp.from(notBefore))
        == 1;
  }

  /** 스캔 곡선을 남긴다. points는 [{"v":..,"i":..}] JSON */
  public void saveScan(long id, Instant scannedAt, double irradianceWm2, List<ScanString> strings) {
    jdbc.update(
        "insert into iv_scan_result (control_id, scanned_at, irradiance_wm2) values (?, ?, ?)",
        id,
        Timestamp.from(scannedAt),
        irradianceWm2);
    jdbc.batchUpdate(
        """
        insert into iv_scan_string (control_id, string_no, plant_string_no, points)
        values (?, ?, ?, ?::jsonb)
        """,
        strings,
        strings.size(),
        (ps, s) -> {
          ps.setLong(1, id);
          ps.setInt(2, s.stringNo());
          ps.setInt(3, s.plantStringNo());
          ps.setString(4, s.points());
        });
  }

  public record ScanString(int stringNo, int plantStringNo, String points) {}

  /** 마지막으로 완료된 스캔 */
  public record ScanResult(
      long id, Instant scannedAt, double irradianceWm2, List<ScanString> strings) {}

  public Optional<ScanResult> latestScan(String deviceId) {
    var head =
        jdbc.query(
            """
            select r.control_id, r.scanned_at, r.irradiance_wm2
            from iv_scan_result r join control_request c on c.id = r.control_id
            where c.device_id = ? and c.status = 'completed'
            order by r.scanned_at desc, r.control_id desc limit 1
            """,
            (rs, i) ->
                new ScanResult(
                    rs.getLong("control_id"),
                    instant(rs, "scanned_at"),
                    rs.getDouble("irradiance_wm2"),
                    List.of()),
            deviceId);
    if (head.isEmpty()) return Optional.empty();
    var scan = head.getFirst();
    var strings =
        jdbc.query(
            """
            select string_no, plant_string_no, points::text as points from iv_scan_string
            where control_id = ? order by string_no
            """,
            (rs, i) ->
                new ScanString(
                    rs.getInt("string_no"), rs.getInt("plant_string_no"), rs.getString("points")),
            scan.id());
    return Optional.of(new ScanResult(scan.id(), scan.scannedAt(), scan.irradianceWm2(), strings));
  }

  /**
   * 시간초과: 30초가 지난 제어·기동정지는 timeout, 3분이 지난 IV 스캔은 failure. 끝난 시각은 기한 시각이다.
   *
   * @return 바꾼 요청 수
   */
  public int expire(
      Instant controlDeadline, Instant scanDeadline, Duration timeout, Duration limit) {
    int n =
        jdbc.update(
            """
            update control_request set status = 'timeout', finished_at = requested_at + ?::interval
            where item <> 'iv_scan' and status in ('requested', 'sending') and requested_at <= ?
            """,
            timeout.toMillis() + " milliseconds",
            Timestamp.from(controlDeadline));
    n +=
        jdbc.update(
            """
            update control_request set status = 'failure', finished_at = requested_at + ?::interval
            where item = 'iv_scan' and status in ('waiting', 'running') and requested_at <= ?
            """,
            limit.toMillis() + " milliseconds",
            Timestamp.from(scanDeadline));
    return n;
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    Timestamp t = rs.getTimestamp(column);
    return t == null ? null : t.toInstant();
  }
}
