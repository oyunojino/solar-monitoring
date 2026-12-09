package dev.solarmonitoring.api.mlpe;

import dev.solarmonitoring.api.mlpe.MlpeTrendCalculator.Bucket;
import dev.solarmonitoring.api.mlpe.MlpeViews.Layout;
import dev.solarmonitoring.api.mlpe.MlpeViews.MlpePlant;
import dev.solarmonitoring.api.mlpe.MlpeViews.Module;
import dev.solarmonitoring.api.mlpe.MlpeViews.Zone;
import dev.solarmonitoring.domain.mlpe.MlpeLayout;
import dev.solarmonitoring.domain.period.PeriodUnit;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * MLPE 구성과 계측 조회. mlpe_measurement의 time은 5분 구간 시작이며, [from, until) 안에서 끝난 구간만 센다. 누적 전력량은 줄지 않으므로
 * 구간의 마지막 값은 최대값으로 읽는다.
 */
@Repository
public class MlpeRepository {

  private final JdbcTemplate jdbc;

  public MlpeRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 구성이 있는 발전소(이름순) */
  public List<MlpePlant> plants(List<String> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.query(
        con -> {
          var ps =
              con.prepareStatement(
                  """
                  select p.id, p.name, p.capacity_kw, p.installed_on,
                    (select count(*) from mlpe_module m where m.plant_id = p.id),
                    (select count(*) from mlpe_zone z where z.plant_id = p.id)
                  from plant p join mlpe_layout l on l.plant_id = p.id
                  where p.id = any(?) order by p.name
                  """);
          ps.setArray(1, con.createArrayOf("text", ids.toArray()));
          return ps;
        },
        (rs, i) ->
            new MlpePlant(
                rs.getString(1),
                rs.getString(2),
                rs.getDouble(3),
                rs.getObject(4, LocalDate.class),
                rs.getInt(5),
                rs.getInt(6)));
  }

  public Optional<Layout> layout(String plantId) {
    var head =
        jdbc.query(
            "select rated_w, string_count from mlpe_layout where plant_id = ?",
            (rs, i) -> new int[] {rs.getInt(1), rs.getInt(2)},
            plantId);
    if (head.isEmpty()) return Optional.empty();
    var zones =
        jdbc.query(
            "select id, name, rows, cols from mlpe_zone where plant_id = ? order by sort_order",
            (rs, i) -> new Zone(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getInt(4)),
            plantId);
    var modules =
        jdbc.query(
            """
            select id, no, zone_id, row_no, col_no, string_no, string_order
            from mlpe_module where plant_id = ? order by no
            """,
            (rs, i) ->
                new Module(
                    rs.getString(1),
                    rs.getInt(2),
                    rs.getString(3),
                    rs.getInt(4),
                    rs.getInt(5),
                    rs.getInt(6),
                    rs.getInt(7)),
            plantId);
    return Optional.of(new Layout(plantId, head.get(0)[0], head.get(0)[1], zones, modules));
  }

  /** 구성 행을 잠근다(트랜잭션 안에서). 구성이 없으면 false */
  public boolean lockLayout(String plantId) {
    return !jdbc.queryForList("select 1 from mlpe_layout where plant_id = ? for update", plantId)
        .isEmpty();
  }

  /** 구역과 모듈을 통째로 바꾼다. 모듈 정격은 그대로 */
  public void replaceLayout(String plantId, MlpeLayout layout) {
    jdbc.update("delete from mlpe_module where plant_id = ?", plantId);
    jdbc.update("delete from mlpe_zone where plant_id = ?", plantId);
    var zones = layout.zones();
    for (int i = 0; i < zones.size(); i++) {
      var z = zones.get(i);
      jdbc.update(
          "insert into mlpe_zone (plant_id, id, name, rows, cols, sort_order) values (?, ?, ?, ?, ?, ?)",
          plantId,
          z.id(),
          z.name(),
          z.rows(),
          z.cols(),
          i + 1);
    }
    jdbc.batchUpdate(
        """
        insert into mlpe_module (plant_id, id, no, zone_id, row_no, col_no, string_no, string_order)
        values (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        layout.modules().stream()
            .map(m ->
                new Object[] {
                  plantId, m.id(), m.no(), m.zoneId(), m.row(), m.col(), m.stringNo(), m.order()
                })
            .toList());
    jdbc.update(
        "update mlpe_layout set string_count = ? where plant_id = ?",
        layout.stringCount(),
        plantId);
  }

  public boolean hasLayout(String plantId) {
    return !jdbc.queryForList("select 1 from mlpe_layout where plant_id = ?", plantId).isEmpty();
  }

  /** 모듈별 마지막 누적 전력량(Wh): before 전에 끝난 구간. 없으면 빠진다. */
  public Map<String, Double> meterBefore(String plantId, Instant before) {
    Map<String, Double> map = new HashMap<>();
    jdbc.query(
        """
        select m.id, x.total_energy_wh from mlpe_module m
        cross join lateral (
          select total_energy_wh from mlpe_measurement
          where plant_id = m.plant_id and module_id = m.id
            and time <= ?::timestamptz - interval '5 minutes'
          order by time desc limit 1
        ) x
        where m.plant_id = ?
        """,
        rs -> {
          map.put(rs.getString(1), rs.getDouble(2));
        },
        Timestamp.from(before),
        plantId);
    return map;
  }

  /** 모듈별 [from, until) 첫 누적 전력량(Wh). 계측이 없으면 빠진다. */
  public Map<String, Double> meterFirstIn(String plantId, Instant from, Instant until) {
    Map<String, Double> map = new HashMap<>();
    jdbc.query(
        """
        select m.id, x.total_energy_wh from mlpe_module m
        cross join lateral (
          select total_energy_wh from mlpe_measurement
          where plant_id = m.plant_id and module_id = m.id
            and time >= ? and time <= ?::timestamptz - interval '5 minutes'
          order by time limit 1
        ) x
        where m.plant_id = ?
        """,
        rs -> {
          map.put(rs.getString(1), rs.getDouble(2));
        },
        Timestamp.from(from),
        Timestamp.from(until),
        plantId);
    return map;
  }

  /** 오늘 마지막 계측 구간의 모듈별 출력. 구간 시작 시각과 함께 */
  public record LatestPower(Instant time, Map<String, Double> powerW) {}

  public LatestPower latestPower(String plantId, Instant from, Instant until) {
    List<Timestamp> last =
        jdbc.queryForList(
            """
            select max(time) from mlpe_measurement
            where plant_id = ? and time >= ? and time <= ?::timestamptz - interval '5 minutes'
            """,
            Timestamp.class,
            plantId,
            Timestamp.from(from),
            Timestamp.from(until));
    if (last.isEmpty() || last.getFirst() == null) return new LatestPower(null, Map.of());
    Map<String, Double> power = new HashMap<>();
    jdbc.query(
        "select module_id, power_w from mlpe_measurement where plant_id = ? and time = ?",
        rs -> {
          power.put(rs.getString(1), rs.getDouble(2));
        },
        plantId,
        last.getFirst());
    return new LatestPower(last.getFirst().toInstant(), power);
  }

  /** 모듈 하나의 구간 집계. unit이 null이면 5분 계측 그대로 */
  public List<Bucket> buckets(
      String plantId, String moduleId, PeriodUnit unit, Instant from, Instant until) {
    String bucket =
        unit == null
            ? "time"
            : switch (unit) {
              case DAY -> "time_bucket('1 hour', time)";
              case MONTH -> "time_bucket('1 day', time, 'Asia/Seoul')";
              case YEAR -> "time_bucket('1 month', time, 'Asia/Seoul')";
            };
    List<Bucket> list = new ArrayList<>();
    jdbc.query(
        """
        select %s as b, sum(power_w), max(coalesce(peak_w, power_w)),
          min(total_energy_wh), max(total_energy_wh)
        from mlpe_measurement
        where plant_id = ? and module_id = ? and time >= ?
          and time <= ?::timestamptz - interval '5 minutes'
        group by 1 order by 1
        """
            .formatted(bucket),
        rs -> {
          list.add(
              new Bucket(
                  rs.getTimestamp(1).toInstant(),
                  rs.getDouble(2),
                  rs.getDouble(3),
                  rs.getDouble(4),
                  rs.getDouble(5)));
        },
        plantId,
        moduleId,
        Timestamp.from(from),
        Timestamp.from(until));
    return list;
  }

  /** 모듈 하나의 before 전 마지막 누적 전력량. 없으면 null */
  public Double moduleMeterBefore(String plantId, String moduleId, Instant before) {
    var list =
        jdbc.queryForList(
            """
            select total_energy_wh from mlpe_measurement
            where plant_id = ? and module_id = ? and time <= ?::timestamptz - interval '5 minutes'
            order by time desc limit 1
            """,
            Double.class,
            plantId,
            moduleId,
            Timestamp.from(before));
    return list.isEmpty() ? null : list.getFirst();
  }
}
