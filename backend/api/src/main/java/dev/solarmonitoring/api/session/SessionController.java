package dev.solarmonitoring.api.session;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.auth.AccessRules;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 로그인한 사용자, 사업자 목록과 전환 (MY-004) */
@RestController
public class SessionController {

  private final AccessScope scope;
  private final UserAccounts accounts;

  public SessionController(AccessScope scope, UserAccounts accounts) {
    this.scope = scope;
    this.accounts = accounts;
  }

  @GetMapping("/api/me")
  public UserAccounts.Me me() {
    return scope.current().me();
  }

  @GetMapping("/api/businesses")
  public List<AccessScope.Business> businesses() {
    return scope.businessesFor(scope.current());
  }

  public record BusinessRequest(Object businessId) {}

  /** 관리자의 조회 기준 사업자를 바꾼다. 다음 로그인에도 유지된다. */
  @PutMapping("/api/me/business")
  public UserAccounts.Me switchBusiness(@RequestBody(required = false) BusinessRequest body) {
    var me = scope.current();
    if (!AccessRules.canSwitchBusiness(me.role())) throw ApiException.forbidden();
    if (body == null
        || !(body.businessId() instanceof String businessId)
        || !scope.canAccessBusiness(me, businessId)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BUSINESS", "사업자를 찾을 수 없습니다.");
    }
    accounts.selectBusiness(me.id(), businessId);
    return accounts.byId(me.id()).orElseThrow(ApiException::unauthorized).me();
  }
}
