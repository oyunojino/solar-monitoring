package dev.solarmonitoring.api.demo;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.TestcontainersConfig;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/** 기준 정보를 바꾼 뒤 되돌리면 시드와 같아지고, 시드 발전소의 기록은 남는다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@Import(TestcontainersConfig.class)
class DemoResetTests {

  @Autowired DemoReset reset;
  @Autowired JdbcTemplate jdbc;

  int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  Map<String, Object> plant(String id) {
    return jdbc.queryForMap(
        "select name, capacity_kw::float8 as capacity, contract_type from plant where id = ?", id);
  }

  @Test
  void 바꾼_기준_정보를_시드로_되돌린다() {
    var haessal1 = plant("p-haessal1");
    var haessal2 = plant("p-haessal2");
    int seedAlarms = count("select count(*) from alarm where plant_id = 'p-solmaru'");

    // 새 발전소(RTU·설정·계측·알람)와 시드 발전소에 연결한 새 설비(알람·제어 기록)
    jdbc.update(
        """
        insert into plant (id, business_id, name, region, latitude, longitude, capacity_kw,
          installed_on, grid_type, contract_type, unit_price, rec_weight)
        values ('p-9999', 'biz-gaon', '초기화시험', '전남 해남군', 34.8, 126.9, 10, '2024-01-01',
          'high', 'spot', null, 1)
        """);
    jdbc.update("insert into rtu (id, name, plant_id) values ('rtu-p-9999', 'RTU-999', 'p-9999')");
    jdbc.update("insert into sim_plant (plant_id) values ('p-9999')");
    jdbc.update(
        """
        insert into device (id, type, model, rated_kw, plant_id, plant_seq) values
          ('INV-950', 'inverter', '시험', 10, 'p-solmaru', 99),
          ('INV-951', 'inverter', '시험', 10, 'p-9999', 1)
        """);
    jdbc.update(
        """
        insert into inverter_measurement (time, device_id, plant_id, active_kw, reactive_kvar,
          voltage_r, voltage_s, voltage_t, current_r, current_s, current_t, dc_voltage_v,
          dc_current_a, temperature_c, total_energy_kwh, energy_kwh, received_at)
        values (now(), 'INV-951', 'p-9999', 1, 0, 380, 380, 380, 1, 1, 1, 600, 1, 30, 1, 0.1, now())
        """);
    jdbc.update(
        """
        insert into alarm (plant_id, device_id, type, level, message, occurred_at) values
          ('p-solmaru', 'INV-950', 'inverter_fault', 'critical', '시험', now()),
          ('p-9999', null, 'comm_loss', 'critical', '시험', now())
        """);
    jdbc.update(
        """
        insert into control_request (plant_id, device_id, requested_by, item, status, requested_at,
          finished_at)
        values ('p-solmaru', 'INV-950', 'u-admin', 'inverter_stop', 'success', now(), now())
        """);

    // 시드 정보 바꾸기: 이름 맞바꾸기, 용량·계약, 설비 해제·순번 맞바꾸기, MLPE, 시뮬레이터, 사업자 선택
    jdbc.update("update plant set name = '임시' where id = 'p-haessal1'");
    jdbc.update("update plant set name = '햇살1발전소' where id = 'p-haessal2'");
    jdbc.update(
        "update plant set name = '햇살2발전소', capacity_kw = 1, contract_type = 'spot', unit_price = null where id = 'p-haessal1'");
    jdbc.update("update device set plant_id = null, plant_seq = null where id = 'INV-001'");
    jdbc.update("update device set plant_seq = 99 where id = 'INV-002'");
    jdbc.update("update device set plant_seq = 2 where id = 'INV-003'");
    jdbc.update("update device set plant_seq = 3 where id = 'INV-002'");
    jdbc.update("delete from mlpe_module where plant_id = 'p-haessal2' and id = 'M48'");
    jdbc.update("update mlpe_zone set name = '바뀐구역' where plant_id = 'p-haessal2' and id = 'z1'");
    jdbc.update(
        "update sim_plant set running = false, since = now(), weather = '비' where plant_id = 'p-noeul'");
    jdbc.update("update app_user set selected_business_id = 'biz-narae' where id = 'u-admin'");

    var result = reset.reset();

    assertThat(result.plants()).isGreaterThanOrEqualTo(1);
    assertThat(result.devices()).isGreaterThanOrEqualTo(2);
    assertThat(count("select count(*) from plant where id = 'p-9999'")).isZero();
    assertThat(count("select count(*) from rtu where plant_id = 'p-9999'")).isZero();
    assertThat(count("select count(*) from inverter_measurement where plant_id = 'p-9999'"))
        .isZero();
    assertThat(count("select count(*) from device where id in ('INV-950', 'INV-951')")).isZero();
    assertThat(count("select count(*) from control_request where device_id = 'INV-950'")).isZero();
    assertThat(count("select count(*) from alarm where plant_id = 'p-solmaru'"))
        .isEqualTo(seedAlarms);

    assertThat(plant("p-haessal1")).isEqualTo(haessal1);
    assertThat(plant("p-haessal2")).isEqualTo(haessal2);
    assertThat(
            jdbc.queryForList(
                "select id || ':' || plant_seq from device where plant_id = 'p-haessal1' and type = 'inverter' and plant_seq <= 3 order by plant_seq",
                String.class))
        .containsExactly("INV-001:1", "INV-002:2", "INV-003:3");
    assertThat(count("select count(*) from mlpe_module where plant_id = 'p-haessal2'"))
        .isEqualTo(48);
    assertThat(
            jdbc.queryForObject(
                "select name from mlpe_zone where plant_id = 'p-haessal2' and id = 'z1'",
                String.class))
        .isEqualTo("A구역");
    assertThat(
            jdbc.queryForMap(
                "select running, since, weather from sim_plant where plant_id = 'p-noeul'"))
        .containsEntry("running", true)
        .containsEntry("since", null)
        .containsEntry("weather", "auto");
    assertThat(count("select count(*) from sim_plant"))
        .isEqualTo(count("select count(*) from plant"));
    assertThat(
            jdbc.queryForObject(
                "select selected_business_id from app_user where id = 'u-admin'", String.class))
        .isEqualTo("biz-gaon");
    assertThat(
            count(
                "select count(*) from information_schema.schemata where schema_name = 'demo_seed'"))
        .isZero();

    // 두 번 해도 같다
    assertThat(reset.reset()).isEqualTo(new DemoReset.Result(0, 0));
  }
}
