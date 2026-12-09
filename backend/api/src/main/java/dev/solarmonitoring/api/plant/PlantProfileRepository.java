package dev.solarmonitoring.api.plant;

import dev.solarmonitoring.api.plant.PlantProfileViews.Contract;
import dev.solarmonitoring.api.plant.PlantProfileViews.Equipment;
import dev.solarmonitoring.api.plant.PlantProfileViews.PlantProfile;
import dev.solarmonitoring.domain.equipment.RtuRules;
import dev.solarmonitoring.domain.plant.PlantInput;
import dev.solarmonitoring.domain.plant.ProvinceCoordinates;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class PlantProfileRepository {

  private static final String SELECT =
      """
      select p.id, p.business_id, p.name, p.region, p.capacity_kw, p.installed_on, p.grid_type,
        p.contract_type, p.unit_price, p.rec_weight,
        (select count(*) from device d where d.plant_id = p.id and d.type = 'inverter') as inverter_count,
        (select coalesce(sum(d.rated_kw), 0) from device d
          where d.plant_id = p.id and d.type = 'inverter') as inverter_kw,
        (select count(*) from device d where d.plant_id = p.id and d.type <> 'inverter') as sensor_count,
        case when exists (select 1 from mlpe_layout l where l.plant_id = p.id)
          then (select count(*) from mlpe_module m where m.plant_id = p.id) end as module_count
      from plant p
      """;

  private final JdbcTemplate jdbc;

  public PlantProfileRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 발전소들(이름순) */
  public List<PlantProfile> profiles(List<String> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.query(
        SELECT + " where p.id = any(?) order by p.name",
        PlantProfileRepository::profile,
        (Object) ids.toArray(String[]::new));
  }

  public Optional<PlantProfile> profile(String id) {
    return jdbc.query(SELECT + " where p.id = ?", PlantProfileRepository::profile, id).stream()
        .findFirst();
  }

  /** 위치 목록(시·도 필터 선택지용) */
  public List<String> regions(List<String> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.queryForList(
        "select region from plant where id = any(?)",
        String.class,
        (Object) ids.toArray(String[]::new));
  }

  /** 다른 발전소 이름. exceptId는 수정 중인 발전소(없으면 null) */
  public List<String> namesExcept(String exceptId) {
    return jdbc.queryForList(
        "select name from plant where id is distinct from ?", String.class, exceptId);
  }

  /** 발전소 이름 중복 검사와 저장 사이에 다른 등록·수정이 끼어들지 않게 막는다(트랜잭션 안에서). */
  public void lockNames() {
    jdbc.execute("lock table plant in share row exclusive mode");
  }

  /**
   * 새 발전소와 RTU, 시뮬레이터 설정을 만든다. ID는 RTU 일련번호로 붙인다(p-0011, RTU-011). 좌표는 시·도 대표 좌표.
   *
   * @return 새 발전소 ID
   */
  public String insert(String businessId, PlantInput v) {
    long no = jdbc.queryForObject("select nextval('rtu_no')", Long.class);
    String id = String.format("p-%04d", no);
    var at = ProvinceCoordinates.of(v.region());
    jdbc.update(
        """
        insert into plant (id, business_id, name, region, latitude, longitude, capacity_kw,
          installed_on, grid_type, contract_type, unit_price, rec_weight)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        id,
        businessId,
        v.name(),
        v.region(),
        at.latitude(),
        at.longitude(),
        v.capacityKw(),
        LocalDate.parse(v.installedOn()),
        v.gridType().code(),
        v.contractType().code(),
        v.unitPrice(),
        v.recWeight());
    jdbc.update(
        "insert into rtu (id, name, plant_id) values (?, ?, ?)",
        "rtu-" + id,
        RtuRules.rtuName(no),
        id);
    jdbc.update("insert into sim_plant (plant_id) values (?)", id);
    return id;
  }

  /** 정보를 바꾼다. 시·도가 바뀌면 좌표도 그 시·도 대표 좌표로 바꾼다. */
  public void update(String id, PlantInput v, boolean provinceChanged) {
    var at = ProvinceCoordinates.of(v.region());
    jdbc.update(
        """
        update plant set name = ?, region = ?,
          latitude = case when ? then ? else latitude end,
          longitude = case when ? then ? else longitude end,
          capacity_kw = ?, installed_on = ?, grid_type = ?, contract_type = ?, unit_price = ?,
          rec_weight = ?, updated_at = now()
        where id = ?
        """,
        v.name(),
        v.region(),
        provinceChanged,
        at.latitude(),
        provinceChanged,
        at.longitude(),
        v.capacityKw(),
        LocalDate.parse(v.installedOn()),
        v.gridType().code(),
        v.contractType().code(),
        v.unitPrice(),
        v.recWeight(),
        id);
  }

  private static PlantProfile profile(ResultSet rs, int i) throws SQLException {
    var price = rs.getBigDecimal("unit_price");
    var modules = rs.getObject("module_count");
    return new PlantProfile(
        rs.getString("id"),
        rs.getString("business_id"),
        rs.getString("name"),
        rs.getString("region"),
        rs.getDouble("capacity_kw"),
        rs.getObject("installed_on", LocalDate.class),
        rs.getString("grid_type"),
        new Contract(
            rs.getString("contract_type"),
            price == null ? null : price.doubleValue(),
            rs.getDouble("rec_weight")),
        new Equipment(
            rs.getInt("inverter_count"),
            rs.getDouble("inverter_kw"),
            rs.getInt("sensor_count"),
            modules == null ? null : ((Number) modules).intValue()));
  }
}
