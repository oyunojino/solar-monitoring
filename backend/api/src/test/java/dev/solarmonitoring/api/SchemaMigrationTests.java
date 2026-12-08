package dev.solarmonitoring.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

/** Flyway 마이그레이션 결과: 시계열 구성, 데이터 제약, 데모 데이터 */
@SpringBootTest
@Import(TestcontainersConfig.class)
class SchemaMigrationTests {

  @Autowired JdbcTemplate jdbc;

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  /* ---------- 시계열 ---------- */

  @Test
  void 계측_테이블은_하이퍼테이블이다() {
    var tables =
        jdbc.queryForList(
            "select hypertable_name from timescaledb_information.hypertables order by 1",
            String.class);
    assertThat(tables)
        .containsExactly(
            "inverter_measurement",
            "mlpe_measurement",
            "rtu_log",
            "sensor_measurement",
            "weather_observation");
  }

  @Test
  void 인버터_시간_일_월_연속_집계가_있다() {
    var views =
        jdbc.queryForList(
            "select view_name from timescaledb_information.continuous_aggregates order by 1",
            String.class);
    assertThat(views).containsExactly("inverter_daily", "inverter_hourly", "inverter_monthly");
  }

  @Test
  void RTU_로그는_90일_보관한다() {
    var dropAfter =
        jdbc.queryForObject(
            """
            select config ->> 'drop_after' from timescaledb_information.jobs
            where proc_name = 'policy_retention' and hypertable_name = 'rtu_log'
            """,
            String.class);
    assertThat(dropAfter).isEqualTo("90 days");
  }

  @Test
  void 시간_집계는_0점1kWh_이상_구간만_발전량으로_센다() {
    // 한국 시간 2026-06-01 12:00 한 시간: 구간 발전량 0.05 + 0.1 + 2.0
    var hour = Instant.parse("2026-06-01T03:00:00Z");
    var energies = List.of(0.05, 0.1, 2.0);
    for (int i = 0; i < energies.size(); i++) {
      insertInverterMeasurement(
          "INV-TEST", hour.plus(5L * i, ChronoUnit.MINUTES), 10.0 * (i + 1), energies.get(i));
    }

    var row =
        jdbc.queryForMap(
            """
            select energy_kwh, counted_energy_kwh, max_kw, samples
            from inverter_hourly where device_id = 'INV-TEST'
            """);
    assertThat((Double) row.get("energy_kwh")).isEqualTo(2.15, offset());
    assertThat((Double) row.get("counted_energy_kwh")).isEqualTo(2.1, offset());
    assertThat((Double) row.get("max_kw")).isEqualTo(30.0, offset());
    assertThat(row.get("samples")).isEqualTo(3L);

    // 일 집계의 하루는 한국 시간 00:00부터
    var day =
        jdbc.queryForObject(
            "select bucket from inverter_daily where device_id = 'INV-TEST'", Timestamp.class);
    assertThat(day.toInstant()).isEqualTo(Instant.parse("2026-05-31T15:00:00Z"));
  }

  @Test
  void 같은_설비_같은_시각의_계측은_한_번만_저장된다() {
    var at = Instant.parse("2026-06-02T03:00:00Z");
    insertInverterMeasurement("INV-DUP", at, 10, 1);
    assertThatThrownBy(() -> insertInverterMeasurement("INV-DUP", at, 10, 1))
        .isInstanceOf(DuplicateKeyException.class);
  }

  /* ---------- 운영 기록 제약 ---------- */

  @Test
  void 해제되지_않은_같은_알람은_다시_만들_수_없고_해제_후에는_만들_수_있다() {
    var id = insertAlarm("INV-021");
    assertThatThrownBy(() -> insertAlarm("INV-021")).isInstanceOf(DuplicateKeyException.class);

    jdbc.update(
        "update alarm set resolved_at = occurred_at + interval '10 minutes' where id = ?", id);
    assertThat(insertAlarm("INV-021")).isNotEqualTo(id);
  }

  @Test
  void 인버터마다_처리_중인_제어는_하나뿐이다() {
    insertControl("INV-031", "active_power", "requested");
    assertThatThrownBy(() -> insertControl("INV-031", "inverter_stop", "sending"))
        .isInstanceOf(DuplicateKeyException.class);
    // IV 스캔은 따로 센다
    insertControl("INV-031", "iv_scan", "waiting");
  }

  @Test
  void IV_스캔에는_제어_상태를_쓸_수_없다() {
    assertThatThrownBy(() -> insertControl("INV-032", "iv_scan", "success"))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  /* ---------- 데모 데이터 ---------- */

  @Test
  void 데모_데이터는_가짜_API와_같은_구성이다() {
    assertThat(count("select count(*) from business")).isEqualTo(2);
    assertThat(count("select count(*) from plant")).isEqualTo(10);
    assertThat(count("select count(*) from app_user")).isEqualTo(3);
    assertThat(count("select count(*) from rtu")).isEqualTo(10);
    assertThat(count("select count(*) from device where type = 'inverter'")).isEqualTo(65);
    assertThat(count("select count(*) from device where type <> 'inverter'")).isEqualTo(21);
    assertThat(count("select count(*) from device where plant_id is null")).isEqualTo(2);
    assertThat(count("select count(*) from mlpe_module where plant_id = 'p-haessal2'"))
        .isEqualTo(48);
    assertThat(count("select count(*) from mlpe_module where plant_id = 'p-gangbyeon'"))
        .isEqualTo(48);
  }

  @Test
  void 발전소_인버터는_연결_순서대로_순번이_붙는다() {
    var seqs =
        jdbc.queryForList(
            """
            select plant_seq from device
            where plant_id = 'p-haessal1' and type = 'inverter' order by id
            """,
            Integer.class);
    assertThat(seqs).containsExactly(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);
  }

  @Test
  void 체험_계정_비밀번호는_BCrypt로_저장된다() {
    assertThat(
            count(
                """
                select count(*) from app_user
                where password_hash like '$2a$%' and crypt('demo1234', password_hash) = password_hash
                """))
        .isEqualTo(3);
  }

  @Test
  void 새_설비_ID는_데모_데이터_다음_번호부터다() {
    assertThat(jdbc.queryForObject("select nextval('device_inverter_no')", Long.class))
        .isEqualTo(66);
  }

  /* ---------- 도우미 ---------- */

  private static org.assertj.core.data.Offset<Double> offset() {
    return org.assertj.core.data.Offset.offset(1e-9);
  }

  private void insertInverterMeasurement(String deviceId, Instant at, double kw, double kwh) {
    jdbc.update(
        """
        insert into inverter_measurement
          (time, device_id, plant_id, active_kw, reactive_kvar,
           voltage_r, voltage_s, voltage_t, current_r, current_s, current_t,
           dc_voltage_v, dc_current_a, temperature_c, total_energy_kwh, energy_kwh, received_at)
        values (?, ?, 'p-test', ?, 0, 380, 380, 380, 10, 10, 10, 600, 12, 40, 1000, ?, ?)
        """,
        Timestamp.from(at),
        deviceId,
        kw,
        kwh,
        Timestamp.from(at.plusSeconds(10)));
  }

  private long insertAlarm(String deviceId) {
    return jdbc.queryForObject(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at)
        select plant_id, id, 'comm_loss', 'warning', '통신 두절', now() from device where id = ?
        returning id
        """,
        Long.class,
        deviceId);
  }

  private void insertControl(String deviceId, String item, String status) {
    jdbc.update(
        """
        insert into control_request (plant_id, device_id, requested_by, item, status, requested_at)
        select plant_id, id, 'u-admin', ?, ?, now() from device where id = ?
        """,
        item,
        status,
        deviceId);
  }
}
