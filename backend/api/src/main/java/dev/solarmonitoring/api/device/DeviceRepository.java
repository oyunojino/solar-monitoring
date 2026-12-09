package dev.solarmonitoring.api.device;

import dev.solarmonitoring.domain.equipment.DeviceInput;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class DeviceRepository {

  /** 프론트 Device와 같은 모양 */
  public record Device(
      String id, String type, String model, Double ratedKw, String plantId, String plantName) {}

  private static final String SELECT =
      """
      select d.id, d.type, d.model, d.rated_kw, d.plant_id, p.name as plant_name
      from device d left join plant p on p.id = d.plant_id
      """;

  private final JdbcTemplate jdbc;

  public DeviceRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 발전소에 연결된 설비 + 미연결 설비. 연결된 것 먼저, 그다음 ID순. type·link는 없으면 null */
  public List<Device> list(String plantId, String type, String link) {
    var sql = new StringBuilder(SELECT + " where (d.plant_id = ? or d.plant_id is null)");
    List<Object> args = new ArrayList<>(List.of(plantId));
    if (type != null) {
      sql.append(" and d.type = ?");
      args.add(type);
    }
    if ("linked".equals(link)) sql.append(" and d.plant_id is not null");
    if ("unlinked".equals(link)) sql.append(" and d.plant_id is null");
    sql.append(" order by d.plant_id is null, d.id");
    return jdbc.query(sql.toString(), DeviceRepository::device, args.toArray());
  }

  public Optional<Device> find(String id) {
    return jdbc.query(SELECT + " where d.id = ?", DeviceRepository::device, id).stream()
        .findFirst();
  }

  /** 미연결로 등록한다. ID는 종류별 일련번호 */
  public String insert(DeviceInput v) {
    String seq = v.type().isSensor() ? "device_sensor_no" : "device_inverter_no";
    long no = jdbc.queryForObject("select nextval('" + seq + "')", Long.class);
    String id = DeviceRules.deviceId(v.type(), no);
    jdbc.update(
        "insert into device (id, type, model, rated_kw) values (?, ?, ?, ?)",
        id,
        v.type().code(),
        v.model(),
        v.ratedKw());
    return id;
  }

  /** 연결·해제와 순번 정하기가 겹치지 않게 발전소 행을 잠근다(트랜잭션 안에서). */
  public void lockPlant(String plantId) {
    jdbc.queryForList("select id from plant where id = ? for update", String.class, plantId);
  }

  /** 설비 행을 잠그고 지금 연결된 발전소를 읽는다. 없는 설비면 빈 값 */
  public Optional<Optional<String>> lockDevice(String id) {
    List<Optional<String>> rows =
        jdbc.query(
            "select plant_id from device where id = ? for update",
            (rs, i) -> Optional.ofNullable(rs.getString("plant_id")),
            id);
    return rows.stream().findFirst();
  }

  /** 발전소에 연결한다. 순번은 같은 종류 안에서 비어 있는 가장 작은 번호(이미 연결된 설비의 이름은 그대로) */
  public void link(String id, String plantId) {
    jdbc.update(
        """
        update device d set plant_id = ?, plant_seq = (
          select min(n) from generate_series(1, (
            select count(*) + 1 from device o where o.plant_id = ? and o.type = d.type)) n
          where not exists (select 1 from device o
            where o.plant_id = ? and o.type = d.type and o.plant_seq = n))
        where d.id = ?
        """,
        plantId,
        plantId,
        plantId,
        id);
  }

  /** 연결을 끊는다. 지난 계측과 이력은 남는다. 이 설비의 해제되지 않은 알람은 더 판정하지 않으므로 해제한다. */
  public void unlink(String id, Instant now) {
    jdbc.update("update device set plant_id = null, plant_seq = null where id = ?", id);
    jdbc.update(
        """
        update alarm set resolved_at = greatest(?, occurred_at)
        where device_id = ? and resolved_at is null
        """,
        Timestamp.from(now),
        id);
  }

  private static Device device(ResultSet rs, int i) throws SQLException {
    BigDecimal rated = rs.getBigDecimal("rated_kw");
    return new Device(
        rs.getString("id"),
        rs.getString("type"),
        rs.getString("model"),
        rated == null ? null : rated.doubleValue(),
        rs.getString("plant_id"),
        rs.getString("plant_name"));
  }
}
