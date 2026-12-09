package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.HistoryCalculator.InverterDay;
import dev.solarmonitoring.api.monitoring.HistoryCalculator.PlantDay;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.monitoring.Thresholds;
import dev.solarmonitoring.domain.period.PeriodRules;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 기간 조회용 조회. 발전량은 시간 집계(inverter_hourly)에서 읽고, 집계 끝이 걸친 시간만 원자료로 더한다. 최대출력과 가동률은 일별 통계에서 읽고, 통계가 없는
 * 날짜(오늘, 아직 계산하지 않은 날)는 같은 DB 함수로 원자료에서 계산한다.
 *
 * <p>5분 구간은 [from, until) 안에서 끝난 것만 센다.
 */
@Repository
public class HistoryRepository {

  private final JdbcTemplate jdbc;

  public HistoryRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 시간(구간 시작 기준) → 발전소 발전량 */
  public Map<Instant, Double> hourlyEnergy(String plantId, Instant from, Instant until) {
    Instant fullUntil = floorHour(until);
    Map<Instant, Double> map = new HashMap<>();
    if (fullUntil.isAfter(from)) {
      jdbc.query(
          """
          select bucket, sum(counted_energy_kwh) from inverter_hourly
          where plant_id = ? and bucket >= ? and bucket < ? group by bucket
          """,
          rs -> {
            map.put(rs.getTimestamp(1).toInstant(), rs.getDouble(2));
          },
          plantId,
          Timestamp.from(from),
          Timestamp.from(fullUntil));
    }
    Instant partFrom = fullUntil.isAfter(from) ? fullUntil : from;
    if (until.isAfter(partFrom)) {
      jdbc.query(
          """
          select time_bucket('1 hour', time), sum(energy_kwh) from inverter_measurement
          where plant_id = ? and time >= ? and time <= ?::timestamptz - interval '5 minutes' and energy_kwh >= ?
          group by 1
          """,
          rs -> {
            map.merge(rs.getTimestamp(1).toInstant(), rs.getDouble(2), Double::sum);
          },
          plantId,
          Timestamp.from(partFrom),
          Timestamp.from(until),
          Thresholds.INTERVAL_ENERGY_MIN_KWH);
    }
    return map;
  }

  /** 기간 발전소 발전량 */
  public double energy(String plantId, Instant from, Instant until) {
    return hourlyEnergy(plantId, from, until).values().stream()
        .mapToDouble(Double::doubleValue)
        .sum();
  }

  /** 인버터 → 기간 발전량 */
  public Map<String, Double> inverterEnergy(String plantId, Instant from, Instant until) {
    Instant fullUntil = floorHour(until);
    Map<String, Double> map = new HashMap<>();
    if (fullUntil.isAfter(from)) {
      jdbc.query(
          """
          select device_id, sum(counted_energy_kwh) from inverter_hourly
          where plant_id = ? and bucket >= ? and bucket < ? group by device_id
          """,
          rs -> {
            map.put(rs.getString(1), rs.getDouble(2));
          },
          plantId,
          Timestamp.from(from),
          Timestamp.from(fullUntil));
    }
    Instant partFrom = fullUntil.isAfter(from) ? fullUntil : from;
    if (until.isAfter(partFrom)) {
      jdbc.query(
          """
          select device_id, sum(energy_kwh) from inverter_measurement
          where plant_id = ? and time >= ? and time <= ?::timestamptz - interval '5 minutes' and energy_kwh >= ?
          group by device_id
          """,
          rs -> {
            map.merge(rs.getString(1), rs.getDouble(2), Double::sum);
          },
          plantId,
          Timestamp.from(partFrom),
          Timestamp.from(until),
          Thresholds.INTERVAL_ENERGY_MIN_KWH);
    }
    return map;
  }

  /** 날짜별 통계. 끝난 날짜는 저장된 통계를, 없거나 진행 중인 날짜는 원자료 계산을 쓴다. */
  public record DayStats(List<PlantDay> plant, List<InverterDay> inverters) {}

  public DayStats dayStats(String plantId, Instant from, Instant until) {
    LocalDate first = from.atZone(Kst.ZONE).toLocalDate();
    LocalDate untilDay = until.atZone(Kst.ZONE).toLocalDate();
    // 끝난 날짜: until이 자정이면 그 전날까지
    boolean untilAtMidnight = untilDay.atStartOfDay(Kst.ZONE).toInstant().equals(until);
    LocalDate lastComplete = untilDay.minusDays(1);
    List<PlantDay> plant = new ArrayList<>();
    List<InverterDay> inverters = new ArrayList<>();
    Set<LocalDate> stored = new HashSet<>();
    if (!lastComplete.isBefore(first)) {
      jdbc.query(
          "select day, max_kw, max_at from plant_day_stat where plant_id = ? and day between ? and ?",
          rs -> {
            stored.add(rs.getObject(1, LocalDate.class));
            plant.add(new PlantDay(instant(rs.getTimestamp(3)), rs.getDouble(2)));
          },
          plantId,
          first,
          lastComplete);
      jdbc.query(
          """
          select device_id, max_kw, max_at, possible_slots, running_slots, day
          from inverter_day_stat where plant_id = ? and day between ? and ?
          """,
          rs -> {
            if (stored.contains(rs.getObject(6, LocalDate.class))) inverters.add(inverterDay(rs));
          },
          plantId,
          first,
          lastComplete);
    }
    // 통계가 없는 날짜를 이어진 구간으로 묶어 원자료로 계산한다.
    LocalDate runStart = null;
    for (LocalDate d = first; !d.isAfter(untilDay); d = d.plusDays(1)) {
      boolean last = d.equals(untilDay);
      if (last && untilAtMidnight) {
        if (runStart != null) compute(plantId, runStart, until, plant, inverters);
        break;
      }
      boolean missing = last || !stored.contains(d);
      if (missing && runStart == null) runStart = d;
      if (!missing && runStart != null) {
        compute(plantId, runStart, startOf(d), plant, inverters);
        runStart = null;
      }
      if (last && runStart != null) compute(plantId, runStart, until, plant, inverters);
    }
    return new DayStats(plant, inverters);
  }

  /** 기간 끝까지 받은 인버터 누적 계량값의 합. 받은 값이 없으면 0 */
  public double cumulativeEnergy(List<String> deviceIds, Instant until) {
    if (deviceIds.isEmpty()) return 0;
    Double sum =
        jdbc.query(
            con -> {
              var ps =
                  con.prepareStatement(
                      """
                      select coalesce(sum(m.total_energy_kwh), 0)
                      from unnest(?::text[]) d(id)
                      cross join lateral (
                        select total_energy_kwh from inverter_measurement
                        where device_id = d.id and time <= ?::timestamptz - interval '5 minutes'
                        order by time desc limit 1
                      ) m
                      """);
              ps.setArray(1, con.createArrayOf("text", deviceIds.toArray()));
              ps.setTimestamp(2, Timestamp.from(until));
              return ps;
            },
            rs -> rs.next() ? rs.getDouble(1) : 0.0);
    return sum == null ? 0 : sum;
  }

  private void compute(
      String plantId,
      LocalDate fromDay,
      Instant until,
      List<PlantDay> plant,
      List<InverterDay> inverters) {
    Timestamp from = Timestamp.from(startOf(fromDay));
    Timestamp to = Timestamp.from(until);
    jdbc.query(
        "select max_kw, max_at from plant_day_stats(?, ?, ?)",
        rs -> {
          plant.add(new PlantDay(instant(rs.getTimestamp(2)), rs.getDouble(1)));
        },
        plantId,
        from,
        to);
    jdbc.query(
        """
        select device_id, max_kw, max_at, possible_slots, running_slots
        from inverter_day_stats(?, ?, ?, ?)
        """,
        rs -> {
          inverters.add(inverterDay(rs));
        },
        plantId,
        from,
        to,
        PeriodRules.AVAILABILITY_IRRADIANCE_WM2);
  }

  private static InverterDay inverterDay(java.sql.ResultSet rs) throws java.sql.SQLException {
    return new InverterDay(
        rs.getString("device_id"),
        rs.getDouble("max_kw"),
        instant(rs.getTimestamp("max_at")),
        rs.getInt("possible_slots"),
        rs.getInt("running_slots"));
  }

  private static Instant instant(Timestamp t) {
    return t == null ? null : t.toInstant();
  }

  private static Instant startOf(LocalDate d) {
    return d.atStartOfDay(Kst.ZONE).toInstant();
  }

  private static Instant floorHour(Instant t) {
    return t.truncatedTo(ChronoUnit.HOURS);
  }
}
