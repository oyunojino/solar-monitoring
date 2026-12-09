package dev.solarmonitoring.api.equipment;

import dev.solarmonitoring.api.equipment.EquipmentViews.RtuLog;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** 설비 포인트와 RTU 조회 */
@Repository
public class EquipmentRepository {

  private final JdbcTemplate jdbc;

  public EquipmentRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 포인트 화면의 설비: 인버터와 일사량계(종류·순번순) */
  public record Device(String id, String type, int seq) {}

  public List<Device> devices(String plantId) {
    return jdbc.query(
        """
        select id, type, plant_seq from device
        where plant_id = ? and type in ('inverter', 'irradiance_sensor')
        order by case type when 'inverter' then 0 else 1 end, plant_seq
        """,
        (rs, i) -> new Device(rs.getString(1), rs.getString(2), rs.getInt(3)),
        plantId);
  }

  /** 인버터 계측 한 줄의 포인트 값 */
  public record InverterRow(
      Instant time,
      Instant receivedAt,
      double activeKw,
      double reactiveKvar,
      double voltageR,
      double voltageS,
      double voltageT,
      double currentR,
      double currentS,
      double currentT,
      double temperatureC,
      double dcVoltageV,
      double dcCurrentA) {}

  public record SensorRow(Instant time, Instant receivedAt, Double irradianceWm2) {}

  /** 설비별 now까지 받은 최근 계측(최신순, from 이후) */
  public Map<String, List<InverterRow>> inverterRows(String plantId, Instant from, Instant now) {
    Map<String, List<InverterRow>> map = new HashMap<>();
    jdbc.query(
        """
        select device_id, time, received_at, active_kw, reactive_kvar, voltage_r, voltage_s,
          voltage_t, current_r, current_s, current_t, temperature_c, dc_voltage_v, dc_current_a
        from inverter_measurement
        where plant_id = ? and time >= ? and received_at <= ?
        order by time desc
        """,
        rs -> {
          map.computeIfAbsent(rs.getString(1), k -> new ArrayList<>())
              .add(
                  new InverterRow(
                      rs.getTimestamp(2).toInstant(),
                      rs.getTimestamp(3).toInstant(),
                      rs.getDouble(4),
                      rs.getDouble(5),
                      rs.getDouble(6),
                      rs.getDouble(7),
                      rs.getDouble(8),
                      rs.getDouble(9),
                      rs.getDouble(10),
                      rs.getDouble(11),
                      rs.getDouble(12),
                      rs.getDouble(13),
                      rs.getDouble(14)));
        },
        plantId,
        Timestamp.from(from),
        Timestamp.from(now));
    return map;
  }

  public Map<String, List<SensorRow>> sensorRows(String plantId, Instant from, Instant now) {
    Map<String, List<SensorRow>> map = new HashMap<>();
    jdbc.query(
        """
        select device_id, time, received_at, irradiance_wm2 from sensor_measurement
        where plant_id = ? and time >= ? and received_at <= ?
        order by time desc
        """,
        rs -> {
          double v = rs.getDouble(4);
          Double irradiance = rs.wasNull() ? null : v;
          map.computeIfAbsent(rs.getString(1), k -> new ArrayList<>())
              .add(
                  new SensorRow(
                      rs.getTimestamp(2).toInstant(), rs.getTimestamp(3).toInstant(), irradiance));
        },
        plantId,
        Timestamp.from(from),
        Timestamp.from(now));
    return map;
  }

  /** 설비별 마지막 수신 시각(now까지). 받은 적이 없으면 빠진다. */
  public Map<String, Instant> lastReceived(List<Device> devices, Instant now) {
    Map<String, Instant> map = new HashMap<>();
    for (Device d : devices) {
      String table = d.type().equals("inverter") ? "inverter_measurement" : "sensor_measurement";
      jdbc.query(
          "select received_at from %s where device_id = ? and received_at <= ? order by time desc limit 1"
              .formatted(table),
          rs -> {
            map.put(d.id(), rs.getTimestamp(1).toInstant());
          },
          d.id(),
          Timestamp.from(now));
    }
    return map;
  }

  /** RTU와 발전소. 발전소 이름은 목록에 쓴다. */
  public record RtuRow(
      String id, String name, String plantId, String plantName, String businessId) {}

  /** 발전소들의 RTU(이름순) */
  public List<RtuRow> rtus(List<String> plantIds) {
    if (plantIds.isEmpty()) return List.of();
    return jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select r.id, r.name, p.id, p.name, p.business_id
                  from rtu r join plant p on p.id = r.plant_id
                  where p.id = any(?) order by r.name
                  """);
          ps.setArray(1, con.createArrayOf("text", plantIds.toArray()));
          return ps;
        },
        (rs, i) ->
            new RtuRow(
                rs.getString(1),
                rs.getString(2),
                rs.getString(3),
                rs.getString(4),
                rs.getString(5)));
  }

  public Optional<RtuRow> rtu(String rtuId) {
    return jdbc
        .query(
            """
            select r.id, r.name, p.id, p.name, p.business_id
            from rtu r join plant p on p.id = r.plant_id where r.id = ?
            """,
            (rs, i) ->
                new RtuRow(
                    rs.getString(1),
                    rs.getString(2),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getString(5)),
            rtuId)
        .stream()
        .findFirst();
  }

  /** RTU별 [from, now] 성공 수신 시각 */
  public Map<String, List<Instant>> successTimes(List<String> rtuIds, Instant from, Instant now) {
    Map<String, List<Instant>> map = new HashMap<>();
    if (rtuIds.isEmpty()) return map;
    jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select rtu_id, time from rtu_log
                  where rtu_id = any(?) and result = 'success' and time >= ? and time <= ?
                  """);
          ps.setArray(1, con.createArrayOf("text", rtuIds.toArray()));
          ps.setTimestamp(2, Timestamp.from(from));
          ps.setTimestamp(3, Timestamp.from(now));
          return ps;
        },
        rs -> {
          map.computeIfAbsent(rs.getString(1), k -> new ArrayList<>())
              .add(rs.getTimestamp(2).toInstant());
        });
    return map;
  }

  /** 마지막 성공 수신 시각(보관 중인 로그에서). 없으면 null */
  public Instant lastSuccess(String rtuId, Instant now) {
    var list =
        jdbc.queryForList(
            """
            select time from rtu_log where rtu_id = ? and result = 'success' and time <= ?
            order by time desc limit 1
            """,
            Timestamp.class,
            rtuId,
            Timestamp.from(now));
    return list.isEmpty() ? null : list.getFirst().toInstant();
  }

  /** 발전소별 연결 설비 수: 인버터 + 일사량계 */
  public Map<String, Integer> deviceCounts(List<String> plantIds) {
    Map<String, Integer> map = new HashMap<>();
    if (plantIds.isEmpty()) return map;
    jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select plant_id, count(*) from device
                  where plant_id = any(?) and type in ('inverter', 'irradiance_sensor')
                  group by plant_id
                  """);
          ps.setArray(1, con.createArrayOf("text", plantIds.toArray()));
          return ps;
        },
        rs -> {
          map.put(rs.getString(1), rs.getInt(2));
        });
    return map;
  }

  /** [from, until) 로그 수 */
  public long logCount(String rtuId, Instant from, Instant until, String result) {
    Long n =
        jdbc.queryForObject(
            """
            select count(*) from rtu_log
            where rtu_id = ? and time >= ? and time < ? and (?::text is null or result = ?)
            """,
            Long.class,
            rtuId,
            Timestamp.from(from),
            Timestamp.from(until),
            result,
            result);
    return n == null ? 0 : n;
  }

  /** [from, until) 로그 한 페이지(최신순) */
  public List<RtuLog> logs(
      String rtuId, Instant from, Instant until, String result, int offset, int limit) {
    return jdbc.query(
        """
        select id, time, type, result, response_ms, message from rtu_log
        where rtu_id = ? and time >= ? and time < ? and (?::text is null or result = ?)
        order by time desc, id desc offset ? limit ?
        """,
        (rs, i) -> {
          int ms = rs.getInt(5);
          Integer responseMs = rs.wasNull() ? null : ms;
          return new RtuLog(
              String.valueOf(rs.getLong(1)),
              rs.getTimestamp(2).toInstant(),
              rs.getString(3),
              rs.getString(4),
              responseMs,
              rs.getString(6));
        },
        rtuId,
        Timestamp.from(from),
        Timestamp.from(until),
        result,
        result,
        offset,
        limit);
  }
}
