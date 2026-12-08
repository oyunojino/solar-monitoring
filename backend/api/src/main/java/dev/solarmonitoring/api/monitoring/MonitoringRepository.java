package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.MonitoringData.ActiveAlarm;
import dev.solarmonitoring.api.monitoring.MonitoringData.Inverter;
import dev.solarmonitoring.api.monitoring.MonitoringData.Plant;
import dev.solarmonitoring.api.monitoring.MonitoringData.Reading;
import dev.solarmonitoring.api.monitoring.MonitoringData.WeatherRow;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import dev.solarmonitoring.domain.plant.GridType;
import java.sql.Array;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** 실시간 모니터링용 조회 */
@Repository
public class MonitoringRepository {

  private static final RowMapper<Plant> PLANT =
      (rs, i) ->
          new Plant(
              rs.getString("id"),
              rs.getString("business_id"),
              rs.getString("name"),
              rs.getString("region"),
              rs.getDouble("latitude"),
              rs.getDouble("longitude"),
              rs.getDouble("capacity_kw"),
              rs.getObject("installed_on", LocalDate.class),
              Coded.fromCode(GridType.class, rs.getString("grid_type")).voltageType());

  private static final String PLANT_COLUMNS =
      "id, business_id, name, region, latitude, longitude, capacity_kw, installed_on, grid_type";

  private final JdbcTemplate jdbc;

  public MonitoringRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<Plant> plant(String id) {
    return jdbc.query("select " + PLANT_COLUMNS + " from plant where id = ?", PLANT, id).stream()
        .findFirst();
  }

  /** 발전소 이름순 */
  public List<Plant> plants(List<String> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  "select " + PLANT_COLUMNS + " from plant where id = any(?) order by name");
          ps.setArray(1, textArray(con, ids));
          return ps;
        },
        PLANT);
  }

  /** 연결된 인버터(발전소 안 순번순) */
  public Map<String, List<Inverter>> inverters(List<String> plantIds) {
    Map<String, List<Inverter>> map = new HashMap<>();
    queryAny(
        """
        select id, plant_id, plant_seq from device
        where type = 'inverter' and plant_id = any(?) order by plant_id, plant_seq
        """,
        plantIds,
        rs -> {
          var inv =
              new Inverter(
                  rs.getString("id"),
                  rs.getString("plant_id"),
                  DeviceRules.inverterName(rs.getInt("plant_seq")));
          map.computeIfAbsent(inv.plantId(), k -> new java.util.ArrayList<>()).add(inv);
        });
    return map;
  }

  /** from 이후 구간의 인버터 계측(발전소별) */
  public Map<String, List<Reading>> readings(List<String> plantIds, Instant from) {
    Map<String, List<Reading>> map = new HashMap<>();
    if (plantIds.isEmpty()) return map;
    jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select plant_id, device_id, time, received_at, active_kw, voltage_r, voltage_s,
                    voltage_t, current_r, current_s, current_t, dc_current_a, temperature_c,
                    total_energy_kwh, energy_kwh
                  from inverter_measurement where plant_id = any(?) and time >= ?
                  order by time
                  """);
          ps.setArray(1, textArray(con, plantIds));
          ps.setTimestamp(2, Timestamp.from(from));
          return ps;
        },
        rs -> {
          map.computeIfAbsent(rs.getString("plant_id"), k -> new java.util.ArrayList<>())
              .add(
                  new Reading(
                      rs.getString("device_id"),
                      rs.getTimestamp("time").toInstant(),
                      rs.getTimestamp("received_at").toInstant(),
                      rs.getDouble("active_kw"),
                      rs.getDouble("voltage_r"),
                      rs.getDouble("voltage_s"),
                      rs.getDouble("voltage_t"),
                      rs.getDouble("current_r"),
                      rs.getDouble("current_s"),
                      rs.getDouble("current_t"),
                      rs.getDouble("dc_current_a"),
                      rs.getDouble("temperature_c"),
                      rs.getDouble("total_energy_kwh"),
                      rs.getDouble("energy_kwh")));
        });
    return map;
  }

  /** 발전소별 최신 일사량(연결된 일사량 센서 평균, now까지 받은 것, from 이후) */
  public Map<String, Double> latestIrradiance(List<String> plantIds, Instant from, Instant now) {
    Map<String, Double> map = new HashMap<>();
    if (plantIds.isEmpty()) return map;
    jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select plant_id, avg(irradiance_wm2) from (
                    select distinct on (s.device_id) s.plant_id, s.irradiance_wm2
                    from sensor_measurement s
                    where s.plant_id = any(?) and s.time >= ? and s.received_at <= ?
                      and s.irradiance_wm2 is not null
                    order by s.device_id, s.time desc
                  ) latest group by plant_id
                  """);
          ps.setArray(1, textArray(con, plantIds));
          ps.setTimestamp(2, Timestamp.from(from));
          ps.setTimestamp(3, Timestamp.from(now));
          return ps;
        },
        rs -> {
          map.put(rs.getString(1), rs.getDouble(2));
        });
    return map;
  }

  /** 발전소별 최신 날씨(now 이전 구간) */
  public Map<String, WeatherRow> latestWeather(List<String> plantIds, Instant from, Instant now) {
    Map<String, WeatherRow> map = new HashMap<>();
    if (plantIds.isEmpty()) return map;
    jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select distinct on (plant_id) plant_id, condition, temperature_c,
                    precipitation_probability
                  from weather_observation where plant_id = any(?) and time >= ? and time < ?
                  order by plant_id, time desc
                  """);
          ps.setArray(1, textArray(con, plantIds));
          ps.setTimestamp(2, Timestamp.from(from));
          ps.setTimestamp(3, Timestamp.from(now));
          return ps;
        },
        rs -> {
          map.put(rs.getString(1), new WeatherRow(rs.getString(2), rs.getDouble(3), rs.getInt(4)));
        });
    return map;
  }

  /** 해제되지 않은 알람(발생 순) */
  public Map<String, List<ActiveAlarm>> activeAlarms(List<String> plantIds) {
    Map<String, List<ActiveAlarm>> map = new HashMap<>();
    queryAny(
        """
        select plant_id, device_id, type, level from alarm
        where plant_id = any(?) and resolved_at is null order by occurred_at
        """,
        plantIds,
        rs -> {
          var a =
              new ActiveAlarm(
                  rs.getString("plant_id"),
                  rs.getString("device_id"),
                  Coded.fromCode(AlarmType.class, rs.getString("type")),
                  rs.getString("level"));
          map.computeIfAbsent(a.plantId(), k -> new java.util.ArrayList<>()).add(a);
        });
    return map;
  }

  private void queryAny(
      String sql, List<String> ids, org.springframework.jdbc.core.RowCallbackHandler handler) {
    if (ids.isEmpty()) return;
    jdbc.query(
        con -> {
          var ps = con.prepareStatement(sql);
          ps.setArray(1, textArray(con, ids));
          return ps;
        },
        handler);
  }

  private static Array textArray(java.sql.Connection con, List<String> ids)
      throws java.sql.SQLException {
    return con.createArrayOf("text", ids.toArray());
  }
}
