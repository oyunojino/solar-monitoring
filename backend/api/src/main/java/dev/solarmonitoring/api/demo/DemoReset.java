package dev.solarmonitoring.api.demo;

import java.sql.Connection;
import java.util.List;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 공개 데모의 기준 정보를 시드로 되돌린다. 누구나 관리자 체험 계정으로 발전소·설비·MLPE 구성·시뮬레이터를 바꿀 수 있어서다.
 *
 * <p>시드 SQL(db/seed/R__demo_seed.sql)을 그대로 임시 스키마(demo_seed)에 넣어 기준으로 삼으므로 시드 값을 두 곳에 두지 않는다. 한
 * 트랜잭션에서:
 *
 * <ol>
 *   <li>시드에 없는 발전소·설비와 그 계측·알람·제어 기록을 지운다.
 *   <li>시드 발전소 정보, 설비 연결, MLPE 구성, 시뮬레이터 설정, 관리자의 사업자 선택을 시드 값으로 되돌린다.
 * </ol>
 *
 * 시드 발전소의 계측·알람·제어 이력은 남긴다. 수집 서비스와 시뮬레이터는 1분 안에 바뀐 기준 정보를 다시 읽는다.
 */
@Component
public class DemoReset {

  static final String SEED = "db/seed/R__demo_seed.sql";
  static final String SCHEMA = "demo_seed";
  static final List<String> TABLES =
      List.of(
          "business",
          "app_user",
          "user_plant",
          "plant",
          "device",
          "rtu",
          "mlpe_layout",
          "mlpe_zone",
          "mlpe_module",
          "sim_plant");

  private static final Logger log = LoggerFactory.getLogger(DemoReset.class);

  private final DataSource dataSource;
  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;

  public DemoReset(DataSource dataSource, JdbcTemplate jdbc, TransactionTemplate tx) {
    this.dataSource = dataSource;
    this.jdbc = jdbc;
    this.tx = tx;
  }

  /** 지운 발전소·설비 수 */
  public record Result(int plants, int devices) {}

  public Result reset() {
    Result result =
        tx.execute(s -> {
          loadSeed();
          Result removed = removeExtras();
          restore();
          jdbc.execute("drop schema " + SCHEMA + " cascade");
          return removed;
        });
    log.info("데모 기준 정보를 시드로 되돌렸습니다: 발전소 {}곳, 설비 {}대 삭제", result.plants(), result.devices());
    return result;
  }

  /** 시드를 임시 스키마에 넣는다. 표 모양(키·검사 포함, 외래 키 제외)은 운영 표와 같다. */
  private void loadSeed() {
    jdbc.execute("drop schema if exists " + SCHEMA + " cascade");
    jdbc.execute("create schema " + SCHEMA);
    for (String t : TABLES)
      jdbc.execute("create table %s.%s (like public.%s including all)".formatted(SCHEMA, t, t));
    jdbc.execute("set local search_path = " + SCHEMA + ", public");
    Connection con = DataSourceUtils.getConnection(dataSource);
    try {
      ScriptUtils.executeSqlScript(con, new ClassPathResource(SEED));
    } finally {
      DataSourceUtils.releaseConnection(con, dataSource);
    }
    jdbc.execute("set local search_path = public");
  }

  /** 시드에 없는 발전소·설비와 그 기록을 지운다. 계측 표는 외래 키가 없어 직접 지운다. */
  private Result removeExtras() {
    String[] plants =
        jdbc.queryForList(
                "select id from plant where id not in (select id from demo_seed.plant)",
                String.class)
            .toArray(String[]::new);
    String[] devices =
        jdbc.queryForList(
                "select id from device where id not in (select id from demo_seed.device)",
                String.class)
            .toArray(String[]::new);
    if (devices.length > 0) {
      for (String t : List.of("alarm", "control_request", "sim_injection"))
        jdbc.update("delete from " + t + " where device_id = any(?)", (Object) devices);
    }
    if (plants.length > 0 || devices.length > 0) {
      for (String t : List.of("inverter_measurement", "sensor_measurement", "inverter_day_stat"))
        jdbc.update(
            "delete from " + t + " where plant_id = any(?) or device_id = any(?)", plants, devices);
    }
    if (plants.length > 0) {
      for (String t : List.of("plant_day_stat", "weather_observation", "mlpe_measurement"))
        jdbc.update("delete from " + t + " where plant_id = any(?)", (Object) plants);
      jdbc.update(
          "delete from rtu_log where rtu_id in (select id from rtu where plant_id = any(?))",
          (Object) plants);
    }
    if (devices.length > 0) jdbc.update("delete from device where id = any(?)", (Object) devices);
    // RTU, 사용자 연결, MLPE 구성, 시뮬레이터 설정, 알람, 제어 기록은 발전소를 따라 지워진다.
    if (plants.length > 0) jdbc.update("delete from plant where id = any(?)", (Object) plants);
    return new Result(plants.length, devices.length);
  }

  private void restore() {
    // 이름을 서로 바꾼 경우 고유 조건에 걸리지 않게 먼저 ID로 바꿔 둔다.
    jdbc.update("update plant set name = id");
    jdbc.update(
        """
        update plant p set business_id = s.business_id, name = s.name, region = s.region,
          latitude = s.latitude, longitude = s.longitude, capacity_kw = s.capacity_kw,
          installed_on = s.installed_on, grid_type = s.grid_type, contract_type = s.contract_type,
          unit_price = s.unit_price, rec_weight = s.rec_weight, updated_at = now()
        from demo_seed.plant s where p.id = s.id
        """);
    // 순번이 서로 겹치지 않게 연결을 모두 풀고 시드대로 다시 잇는다.
    jdbc.update("update device set plant_id = null, plant_seq = null");
    jdbc.update(
        """
        update device d set model = s.model, rated_kw = s.rated_kw, plant_id = s.plant_id,
          plant_seq = s.plant_seq
        from demo_seed.device s where d.id = s.id
        """);
    jdbc.update("delete from mlpe_layout");
    jdbc.update("insert into mlpe_layout select * from demo_seed.mlpe_layout");
    jdbc.update("insert into mlpe_zone select * from demo_seed.mlpe_zone");
    jdbc.update("insert into mlpe_module select * from demo_seed.mlpe_module");
    jdbc.update("delete from sim_plant");
    jdbc.update("insert into sim_plant select * from demo_seed.sim_plant");
    jdbc.update(
        """
        update app_user u set selected_business_id = s.selected_business_id
        from demo_seed.app_user s where u.id = s.id
        """);
  }
}
