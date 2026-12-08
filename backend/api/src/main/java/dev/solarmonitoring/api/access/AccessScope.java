package dev.solarmonitoring.api.access;

import dev.solarmonitoring.api.auth.UserAccounts;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.auth.AccessRules;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/**
 * 계정별 조회 범위 (AUTH-002, MY-004). 모든 조회 API는 여기서 사업자와 발전소를 확인한다.
 *
 * <ul>
 *   <li>사업자: 관리자는 전체, 운영자·고객은 소속 사업자만
 *   <li>발전소: 관리자는 기준 사업자의 전체, 운영자·고객은 연결된 발전소만
 * </ul>
 */
@Component
public class AccessScope {

  /** 사업자 목록 항목. 프론트 Business와 같다. */
  public record Business(String id, String name) {}

  private final UserAccounts accounts;
  private final JdbcTemplate jdbc;

  public AccessScope(UserAccounts accounts, JdbcTemplate jdbc) {
    this.accounts = accounts;
    this.jdbc = jdbc;
  }

  /** 요청한 사용자. 토큰은 유효해도 계정이 없거나 비활성이면 401 */
  public Account current() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (!(auth instanceof JwtAuthenticationToken jwt)) throw ApiException.unauthorized();
    return accounts
        .byId(jwt.getToken().getSubject())
        .filter(Account::active)
        .orElseThrow(ApiException::unauthorized);
  }

  public List<Business> businessesFor(Account account) {
    List<Business> all =
        jdbc.query(
            "select id, name from business order by name",
            (rs, i) -> new Business(rs.getString("id"), rs.getString("name")));
    return all.stream()
        .filter(b -> AccessRules.canAccessBusiness(account.role(), account.businessId(), b.id()))
        .toList();
  }

  public boolean canAccessBusiness(Account account, String businessId) {
    return businessesFor(account).stream().anyMatch(b -> b.id().equals(businessId));
  }

  /** 조회 기준 사업자 안에서 볼 수 있는 발전소(이름순) */
  public List<String> visiblePlantIds(Account account) {
    var ids = visiblePlantIds(account, account.currentBusinessId());
    return ids == null ? List.of() : ids;
  }

  /** 사업자 안에서 볼 수 있는 발전소(이름순). 사업자를 볼 수 없으면 null */
  public List<String> visiblePlantIds(Account account, String businessId) {
    if (businessId == null || !canAccessBusiness(account, businessId)) return null;
    List<String> inBusiness =
        jdbc.queryForList(
            "select id from plant where business_id = ? order by name", String.class, businessId);
    return AccessRules.visiblePlants(
        account.role(), inBusiness, accounts.assignedPlants(account.id()));
  }

  /** 없는 발전소면 404, 볼 수 없는 발전소면 403. 발전소가 속한 사업자 기준으로 본다. */
  public void requirePlant(Account account, String plantId) {
    List<String> business =
        jdbc.queryForList("select business_id from plant where id = ?", String.class, plantId);
    if (business.isEmpty()) throw ApiException.plantNotFound();
    var visible = visiblePlantIds(account, business.getFirst());
    if (visible == null || !visible.contains(plantId)) throw ApiException.forbidden();
  }
}
