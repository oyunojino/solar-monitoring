package dev.solarmonitoring.domain.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class AccessRulesTest {

  @Test
  void 관리자는_고른_사업자_나머지는_소속_사업자가_기준() {
    assertThat(AccessRules.currentBusiness(Role.ADMIN, "biz-a", "biz-b")).isEqualTo("biz-b");
    assertThat(AccessRules.currentBusiness(Role.ADMIN, "biz-a", null)).isEqualTo("biz-a");
    assertThat(AccessRules.currentBusiness(Role.OPERATOR, "biz-a", "biz-b")).isEqualTo("biz-a");
  }

  @Test
  void 관리자만_다른_사업자를_보고_바꿀_수_있다() {
    assertThat(AccessRules.canAccessBusiness(Role.ADMIN, "biz-a", "biz-b")).isTrue();
    assertThat(AccessRules.canAccessBusiness(Role.CUSTOMER, "biz-a", "biz-b")).isFalse();
    assertThat(AccessRules.canAccessBusiness(Role.CUSTOMER, "biz-a", "biz-a")).isTrue();
    assertThat(AccessRules.canSwitchBusiness(Role.ADMIN)).isTrue();
    assertThat(AccessRules.canSwitchBusiness(Role.OPERATOR)).isFalse();
  }

  @Test
  void 운영자와_고객은_연결된_발전소만_본다() {
    var inBiz = List.of("p1", "p2", "p3");
    assertThat(AccessRules.visiblePlants(Role.ADMIN, inBiz, List.of()))
        .containsExactly("p1", "p2", "p3");
    assertThat(AccessRules.visiblePlants(Role.OPERATOR, inBiz, List.of("p3", "p1", "p9")))
        .containsExactly("p1", "p3");
    assertThat(AccessRules.visiblePlants(Role.CUSTOMER, inBiz, List.of())).isEmpty();
  }

  @Test
  void 실패_5회부터_막는다() {
    assertThat(AccessRules.loginBlocked(4)).isFalse();
    assertThat(AccessRules.loginBlocked(5)).isTrue();
  }
}
