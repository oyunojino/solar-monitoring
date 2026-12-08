package dev.solarmonitoring.api.auth;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.auth.AccessRules;
import dev.solarmonitoring.domain.auth.Role;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** 계정(app_user) */
@Repository
public class UserAccounts {

  /** 계정 한 줄. businessId는 소속, selectedBusinessId는 관리자가 고른 조회 기준 */
  public record Account(
      String id,
      String loginId,
      String passwordHash,
      String name,
      Role role,
      String businessId,
      String selectedBusinessId,
      boolean active) {

    /** 조회 기준 사업자 */
    public String currentBusinessId() {
      return AccessRules.currentBusiness(role, businessId, selectedBusinessId);
    }

    public Me me() {
      return new Me(id, name, role.code(), currentBusinessId());
    }
  }

  /** 로그인한 사용자. 프론트 Me와 같다. */
  public record Me(String id, String name, String role, String businessId) {}

  private static final RowMapper<Account> MAPPER =
      (rs, i) ->
          new Account(
              rs.getString("id"),
              rs.getString("login_id"),
              rs.getString("password_hash"),
              rs.getString("name"),
              Coded.fromCode(Role.class, rs.getString("role")),
              rs.getString("business_id"),
              rs.getString("selected_business_id"),
              rs.getBoolean("active"));

  private static final String COLUMNS =
      "id, login_id, password_hash, name, role, business_id, selected_business_id, active";

  private final JdbcTemplate jdbc;

  public UserAccounts(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<Account> byLoginId(String loginId) {
    return one("select " + COLUMNS + " from app_user where login_id = ?", loginId);
  }

  public Optional<Account> byId(String id) {
    return one("select " + COLUMNS + " from app_user where id = ?", id);
  }

  public void selectBusiness(String userId, String businessId) {
    jdbc.update("update app_user set selected_business_id = ? where id = ?", businessId, userId);
  }

  /** 계정에 연결된 발전소 */
  public List<String> assignedPlants(String userId) {
    return jdbc.queryForList(
        "select plant_id from user_plant where user_id = ?", String.class, userId);
  }

  private Optional<Account> one(String sql, Object arg) {
    return jdbc.query(sql, MAPPER, arg).stream().findFirst();
  }
}
