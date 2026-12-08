package dev.solarmonitoring.ingest.store;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** 계측값 저장. 같은 설비·구간이 이미 있으면 넣지 않는다(기본 키). */
@Repository
public class MeasurementStore {

  public record InverterRow(
      Instant time,
      String deviceId,
      String plantId,
      double activeKw,
      double reactiveKvar,
      double voltageR,
      double voltageS,
      double voltageT,
      double currentR,
      double currentS,
      double currentT,
      double dcVoltageV,
      double dcCurrentA,
      double temperatureC,
      double totalEnergyKwh,
      double energyKwh,
      Instant receivedAt) {

    public String key() {
      return MeasurementStore.key(deviceId, time);
    }
  }

  public static String key(String deviceId, Instant time) {
    return deviceId + "|" + time.toEpochMilli();
  }

  public record SensorRow(
      Instant time, String deviceId, String plantId, double irradianceWm2, Instant receivedAt) {}

  public record ModuleRow(
      Instant time,
      String plantId,
      String moduleId,
      double powerW,
      double peakW,
      double totalEnergyWh,
      Instant receivedAt) {}

  public record WeatherRow(
      Instant time, String plantId, String condition, double temperatureC, int precipitation) {}

  private static final Columns<InverterRow> INVERTER =
      new Columns<InverterRow>()
          .time(InverterRow::time)
          .text(InverterRow::deviceId)
          .text(InverterRow::plantId)
          .float8(InverterRow::activeKw)
          .float8(InverterRow::reactiveKvar)
          .float8(InverterRow::voltageR)
          .float8(InverterRow::voltageS)
          .float8(InverterRow::voltageT)
          .float8(InverterRow::currentR)
          .float8(InverterRow::currentS)
          .float8(InverterRow::currentT)
          .float8(InverterRow::dcVoltageV)
          .float8(InverterRow::dcCurrentA)
          .float8(InverterRow::temperatureC)
          .float8(InverterRow::totalEnergyKwh)
          .float8(InverterRow::energyKwh)
          .time(InverterRow::receivedAt);

  private static final Columns<SensorRow> SENSOR =
      new Columns<SensorRow>()
          .time(SensorRow::time)
          .text(SensorRow::deviceId)
          .text(SensorRow::plantId)
          .float8(SensorRow::irradianceWm2)
          .time(SensorRow::receivedAt);

  private static final Columns<ModuleRow> MODULE =
      new Columns<ModuleRow>()
          .time(ModuleRow::time)
          .text(ModuleRow::plantId)
          .text(ModuleRow::moduleId)
          .float8(ModuleRow::powerW)
          .float8(ModuleRow::peakW)
          .float8(ModuleRow::totalEnergyWh)
          .time(ModuleRow::receivedAt);

  private static final Columns<WeatherRow> WEATHER =
      new Columns<WeatherRow>()
          .time(WeatherRow::time)
          .text(WeatherRow::plantId)
          .text(WeatherRow::condition)
          .float8(WeatherRow::temperatureC)
          .int4(WeatherRow::precipitation);

  private final JdbcTemplate jdbc;

  public MeasurementStore(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 인버터 계측을 넣고, 실제로 들어간 행의 키(설비|구간)를 돌려준다. */
  public Set<String> insertInverters(List<InverterRow> rows) {
    Set<String> inserted = new HashSet<>();
    if (rows.isEmpty()) return inserted;
    String sql =
        """
        insert into inverter_measurement (time, device_id, plant_id, active_kw, reactive_kvar,
          voltage_r, voltage_s, voltage_t, current_r, current_s, current_t, dc_voltage_v,
          dc_current_a, temperature_c, total_energy_kwh, energy_kwh, received_at)
        select * from %s
        on conflict do nothing
        returning device_id, time
        """
            .formatted(INVERTER.unnest());
    jdbc.query(
        con -> {
          var ps = con.prepareStatement(sql);
          INVERTER.bind(con, ps, rows);
          return ps;
        },
        rs -> {
          inserted.add(key(rs.getString(1), rs.getTimestamp(2).toInstant()));
        });
    return inserted;
  }

  public void insertSensors(List<SensorRow> rows) {
    insert(
        "sensor_measurement (time, device_id, plant_id, irradiance_wm2, received_at)",
        SENSOR,
        rows);
  }

  public void insertModules(List<ModuleRow> rows) {
    insert(
        "mlpe_measurement (time, plant_id, module_id, power_w, peak_w, total_energy_wh, received_at)",
        MODULE,
        rows);
  }

  public void insertWeather(List<WeatherRow> rows) {
    insert(
        "weather_observation (time, plant_id, condition, temperature_c, precipitation_probability)",
        WEATHER,
        rows);
  }

  private <R> void insert(String target, Columns<R> columns, List<R> rows) {
    if (rows.isEmpty()) return;
    String sql =
        "insert into %s select * from %s on conflict do nothing"
            .formatted(target, columns.unnest());
    jdbc.update(con -> {
      var ps = con.prepareStatement(sql);
      columns.bind(con, ps, rows);
      return ps;
    });
  }
}
