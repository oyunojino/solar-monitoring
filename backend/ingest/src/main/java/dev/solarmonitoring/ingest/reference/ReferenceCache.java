package dev.solarmonitoring.ingest.reference;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import dev.solarmonitoring.domain.monitoring.VoltageType;
import dev.solarmonitoring.domain.plant.GridType;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** 판정에 쓰는 기준 정보(발전소 전압 기준, 인버터 정격·이름, RTU). 1분마다 다시 읽는다. */
@Component
public class ReferenceCache {

  static final Duration TTL = Duration.ofMinutes(1);

  public record Inverter(String id, String plantId, String name, double ratedKw) {}

  public record Plant(String id, VoltageType voltageType, String rtuId, List<Inverter> inverters) {}

  private record Snapshot(Map<String, Plant> plants, Map<String, Inverter> inverters, Instant at) {}

  private final JdbcTemplate jdbc;
  private final Clock clock;
  private volatile Snapshot snapshot;

  public ReferenceCache(JdbcTemplate jdbc, Clock clock) {
    this.jdbc = jdbc;
    this.clock = clock;
  }

  public Plant plant(String plantId) {
    return current().plants().get(plantId);
  }

  public Inverter inverter(String deviceId) {
    return current().inverters().get(deviceId);
  }

  public List<Plant> plants() {
    return List.copyOf(current().plants().values());
  }

  /** 다음 조회에서 다시 읽는다. */
  public void invalidate() {
    snapshot = null;
  }

  private Snapshot current() {
    Snapshot s = snapshot;
    Instant now = clock.instant();
    if (s == null || !now.isBefore(s.at().plus(TTL))) {
      s = load(now);
      snapshot = s;
    }
    return s;
  }

  private Snapshot load(Instant now) {
    Map<String, Inverter> inverters = new HashMap<>();
    Map<String, List<Inverter>> byPlant = new HashMap<>();
    jdbc.query(
        """
        select id, plant_id, plant_seq, rated_kw from device
        where type = 'inverter' and plant_id is not null order by plant_id, plant_seq
        """,
        rs -> {
          var inv =
              new Inverter(
                  rs.getString("id"),
                  rs.getString("plant_id"),
                  DeviceRules.inverterName(rs.getInt("plant_seq")),
                  rs.getDouble("rated_kw"));
          inverters.put(inv.id(), inv);
          byPlant.computeIfAbsent(inv.plantId(), k -> new ArrayList<>()).add(inv);
        });
    Map<String, Plant> plants = new HashMap<>();
    jdbc.query(
        "select p.id, p.grid_type, r.id as rtu_id from plant p left join rtu r on r.plant_id = p.id",
        rs -> {
          String id = rs.getString("id");
          plants.put(
              id,
              new Plant(
                  id,
                  Coded.fromCode(GridType.class, rs.getString("grid_type")).voltageType(),
                  rs.getString("rtu_id"),
                  List.copyOf(byPlant.getOrDefault(id, List.of()))));
        });
    return new Snapshot(plants, inverters, now);
  }
}
