package dev.solarmonitoring.simulator.source;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.plant.GridType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** 시뮬레이터가 읽는 DB 값. 읽기 전용이다(연결도 읽기 전용으로 연다). 계측값은 Kafka로만 보낸다. */
@Repository
public class SimulatorSource {

  private final JdbcTemplate jdbc;

  public SimulatorSource(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public record PlantRow(
      String id, String rtuId, LocalDate installedOn, double latitude, GridType gridType) {}

  public record InverterRow(String plantId, String deviceId, int seq, double ratedKw) {}

  public record SensorRow(String plantId, String deviceId) {}

  public record ModuleRow(String plantId, String moduleId, int no) {}

  /** 시뮬레이터 발전소 설정. since: 마지막 시작·정지 시각, weather: "auto" 또는 "맑음" 등 */
  public record SimPlantRow(String plantId, boolean running, Instant since, String weather) {}

  /** 이상 상황 주입. deviceId는 대상이 인버터일 때만 */
  public record InjectionRow(
      long id,
      String plantId,
      String targetKind,
      String deviceId,
      String type,
      Instant startedAt,
      Instant endsAt) {}

  /** 성공한 제어·기동정지. setting은 JSON 글자(없으면 null), finishedAt은 효력 시각 */
  public record ControlRow(String deviceId, String item, String setting, Instant finishedAt) {}

  /** 성공한 제어·기동정지(효력 시각순). 다시 시작할 때 현재 설정을 되살린다. */
  public List<ControlRow> successfulControls() {
    return jdbc.query(
        """
        select device_id, item, setting::text as setting, finished_at from control_request
        where status = 'success' and item <> 'iv_scan'
        order by finished_at, id
        """,
        (rs, i) ->
            new ControlRow(
                rs.getString("device_id"),
                rs.getString("item"),
                rs.getString("setting"),
                instant(rs.getTimestamp("finished_at"))));
  }

  private static Instant instant(Timestamp t) {
    return t == null ? null : t.toInstant();
  }

  public List<PlantRow> plants() {
    return jdbc.query(
        """
        select p.id, r.id as rtu_id, p.installed_on, p.latitude, p.grid_type
        from plant p left join rtu r on r.plant_id = p.id
        order by p.id
        """,
        (rs, i) ->
            new PlantRow(
                rs.getString("id"),
                rs.getString("rtu_id"),
                rs.getObject("installed_on", LocalDate.class),
                rs.getDouble("latitude"),
                Coded.fromCode(GridType.class, rs.getString("grid_type"))));
  }

  /** 발전소에 연결된 인버터(순번순) */
  public List<InverterRow> inverters() {
    return jdbc.query(
        """
        select plant_id, id, plant_seq, rated_kw from device
        where type = 'inverter' and plant_id is not null
        order by plant_id, plant_seq
        """,
        (rs, i) ->
            new InverterRow(
                rs.getString("plant_id"),
                rs.getString("id"),
                rs.getInt("plant_seq"),
                rs.getDouble("rated_kw")));
  }

  /** 발전소에 연결된 일사량 센서. 온도 센서는 계측값을 만들지 않는다. */
  public List<SensorRow> irradianceSensors() {
    return jdbc.query(
        """
        select plant_id, id from device
        where type = 'irradiance_sensor' and plant_id is not null
        order by plant_id, plant_seq
        """,
        (rs, i) -> new SensorRow(rs.getString("plant_id"), rs.getString("id")));
  }

  public List<ModuleRow> modules() {
    return jdbc.query(
        "select plant_id, id, no from mlpe_module order by plant_id, no",
        (rs, i) -> new ModuleRow(rs.getString("plant_id"), rs.getString("id"), rs.getInt("no")));
  }

  public Map<String, SimPlantRow> simPlants() {
    Map<String, SimPlantRow> map = new HashMap<>();
    jdbc.query(
        "select plant_id, running, since, weather from sim_plant",
        rs -> {
          map.put(
              rs.getString("plant_id"),
              new SimPlantRow(
                  rs.getString("plant_id"),
                  rs.getBoolean("running"),
                  instant(rs.getTimestamp("since")),
                  rs.getString("weather")));
        });
    return map;
  }

  /** after 이후에 끝나는 주입 */
  public List<InjectionRow> injectionsEndingAfter(Instant after) {
    return jdbc.query(
        """
        select id, plant_id, target_kind, device_id, type, started_at, ends_at
        from sim_injection where ends_at > ? order by started_at
        """,
        (rs, i) ->
            new InjectionRow(
                rs.getLong("id"),
                rs.getString("plant_id"),
                rs.getString("target_kind"),
                rs.getString("device_id"),
                rs.getString("type"),
                instant(rs.getTimestamp("started_at")),
                instant(rs.getTimestamp("ends_at"))),
        Timestamp.from(after));
  }

  /** 발전소의 마지막 저장 계측 구간 시작. 없으면 null */
  public Instant lastStoredInterval(String plantId) {
    List<Timestamp> t =
        jdbc.queryForList(
            "select time from inverter_measurement where plant_id = ? order by time desc limit 1",
            Timestamp.class,
            plantId);
    return t.isEmpty() ? null : t.getFirst().toInstant();
  }

  /** 인버터별 마지막 누적 전력량(kWh) */
  public Map<String, Double> lastInverterTotals(String plantId) {
    Map<String, Double> map = new HashMap<>();
    jdbc.query(
        """
        select distinct on (device_id) device_id, total_energy_kwh from inverter_measurement
        where plant_id = ? order by device_id, time desc
        """,
        rs -> {
          map.put(rs.getString(1), rs.getDouble(2));
        },
        plantId);
    return map;
  }

  /** 모듈별 마지막 누적 전력량(Wh) */
  public Map<String, Double> lastModuleTotals(String plantId) {
    Map<String, Double> map = new HashMap<>();
    jdbc.query(
        """
        select distinct on (module_id) module_id, total_energy_wh from mlpe_measurement
        where plant_id = ? order by module_id, time desc
        """,
        rs -> {
          map.put(rs.getString(1), rs.getDouble(2));
        },
        plantId);
    return map;
  }
}
