package dev.solarmonitoring.api.simulator;

import dev.solarmonitoring.api.simulator.SimulatorViews.SimInjectionRecord;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimPlant;
import dev.solarmonitoring.api.simulator.SimulatorViews.Target;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import dev.solarmonitoring.domain.simulator.SimulatorRules;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** 시뮬레이터 설정(sim_plant)과 이상 주입 이력(sim_injection). 시뮬레이터는 이 표를 읽어 반영한다. */
@Repository
public class SimulatorRepository {

  private static final String PLANT_SELECT =
      """
      select p.id, p.name, coalesce(s.running, true) as running, s.since,
        coalesce(s.weather, 'auto') as weather, coalesce(r.name, '') as rtu_name,
        (select count(*) from device d where d.plant_id = p.id and d.type = 'inverter') as inverters
      from plant p
        left join sim_plant s on s.plant_id = p.id
        left join rtu r on r.plant_id = p.id
      """;

  private static final String INJECTION_SELECT =
      """
      select j.id, j.plant_id, p.name as plant_name, j.target_kind, j.device_id, d.plant_id as device_plant,
        d.plant_seq, coalesce(r.name, '') as rtu_name, j.type, j.started_at, j.ends_at,
        u.name as requested_by
      from sim_injection j
        join plant p on p.id = j.plant_id
        join app_user u on u.id = j.requested_by
        left join device d on d.id = j.device_id
        left join rtu r on r.plant_id = j.plant_id
      """;

  private final JdbcTemplate jdbc;

  public SimulatorRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 발전소들(이름순) */
  public List<SimPlant> plants(List<String> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.query(
        PLANT_SELECT + " where p.id = any(?) order by p.name",
        SimulatorRepository::simPlant,
        (Object) ids.toArray(String[]::new));
  }

  public Optional<SimPlant> plant(String id) {
    return jdbc.query(PLANT_SELECT + " where p.id = ?", SimulatorRepository::simPlant, id).stream()
        .findFirst();
  }

  /** 설정 행을 (없으면 만들어) 잠그고 실행 중인지 돌려준다(트랜잭션 안에서). */
  public boolean lockSim(String plantId) {
    jdbc.update("insert into sim_plant (plant_id) values (?) on conflict do nothing", plantId);
    return jdbc.queryForObject(
        "select running from sim_plant where plant_id = ? for update", Boolean.class, plantId);
  }

  public void setWeather(String plantId, String weather) {
    jdbc.update("update sim_plant set weather = ? where plant_id = ?", weather, plantId);
  }

  /** 시작·정지. 이미 그 상태면 그대로 둔다(시각도 바꾸지 않는다). */
  public void setRunning(String plantId, boolean running, Instant now) {
    jdbc.update(
        "update sim_plant set running = ?, since = ? where plant_id = ? and running <> ?",
        running,
        Timestamp.from(now),
        plantId,
        running);
  }

  /** 발전소 안 순번의 인버터 ID. 없으면 빈 값 */
  public Optional<String> inverterAt(String plantId, int seq) {
    return jdbc
        .queryForList(
            "select id from device where plant_id = ? and type = 'inverter' and plant_seq = ?",
            String.class,
            plantId,
            seq)
        .stream()
        .findFirst();
  }

  /** 같은 대상(RTU 또는 그 인버터)에 진행 중인 주입이 있는지 */
  public boolean injecting(String plantId, String deviceId, Instant now) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            """
            select exists (select 1 from sim_injection where plant_id = ? and ends_at > ?
              and device_id is not distinct from ?)
            """,
            Boolean.class,
            plantId,
            Timestamp.from(now),
            deviceId));
  }

  public long insertInjection(
      String plantId,
      String deviceId,
      String type,
      Instant startedAt,
      Instant endsAt,
      String userId) {
    return jdbc.queryForObject(
        """
        insert into sim_injection (plant_id, target_kind, device_id, type, started_at, ends_at,
          requested_by)
        values (?, ?, ?, ?, ?, ?, ?) returning id
        """,
        Long.class,
        plantId,
        deviceId == null ? "rtu" : "inverter",
        deviceId,
        type,
        Timestamp.from(startedAt),
        Timestamp.from(endsAt),
        userId);
  }

  /** 발전소들의 주입 이력, 최신순 */
  public List<SimInjectionRecord> injections(List<String> plantIds, Instant now) {
    if (plantIds.isEmpty()) return List.of();
    return jdbc.query(
        INJECTION_SELECT + " where j.plant_id = any(?) order by j.started_at desc, j.id desc",
        (rs, i) -> injection(rs, now),
        (Object) plantIds.toArray(String[]::new));
  }

  public SimInjectionRecord injection(long id, Instant now) {
    return jdbc.queryForObject(
        INJECTION_SELECT + " where j.id = ?", (rs, i) -> injection(rs, now), id);
  }

  private static SimPlant simPlant(ResultSet rs, int i) throws SQLException {
    Timestamp since = rs.getTimestamp("since");
    return new SimPlant(
        rs.getString("id"),
        rs.getString("name"),
        rs.getBoolean("running"),
        since == null ? null : since.toInstant(),
        rs.getString("weather"),
        rs.getInt("inverters"),
        rs.getString("rtu_name"));
  }

  /** 인버터 대상은 지금 순번으로 이름을 붙인다. 그 발전소에서 연결이 해제됐으면 설비 ID를 쓴다(순번 0). */
  private static SimInjectionRecord injection(ResultSet rs, Instant now) throws SQLException {
    Instant ends = rs.getTimestamp("ends_at").toInstant();
    String plantId = rs.getString("plant_id");
    Target target;
    String name;
    if ("rtu".equals(rs.getString("target_kind"))) {
      target = new Target("rtu", null);
      name = rs.getString("rtu_name");
    } else {
      boolean linked = plantId.equals(rs.getString("device_plant"));
      int seq = linked ? rs.getInt("plant_seq") : 0;
      target = new Target("inverter", seq);
      name = linked ? DeviceRules.inverterName(seq) : rs.getString("device_id");
    }
    return new SimInjectionRecord(
        String.valueOf(rs.getLong("id")),
        plantId,
        rs.getString("plant_name"),
        target,
        name,
        rs.getString("type"),
        rs.getTimestamp("started_at").toInstant(),
        ends,
        SimulatorRules.isRunning(ends, now) ? "running" : "ended",
        rs.getString("requested_by"));
  }
}
