package dev.solarmonitoring.domain.auth;

import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.Set;

/** 계정별 조회 범위(AUTH-002, MY-004)와 로그인 규칙(AUTH-001) */
public final class AccessRules {

  /** 액세스 토큰 유효 시간 */
  public static final Duration ACCESS_TOKEN_TTL = Duration.ofMinutes(15);

  /** 리프레시 토큰 유효 시간 */
  public static final Duration REFRESH_TOKEN_TTL = Duration.ofDays(7);

  /** 로그인 실패 제한: 이 시간 안에 */
  public static final Duration LOGIN_FAILURE_WINDOW = Duration.ofMinutes(10);

  /** 로그인 실패 제한: 이만큼 틀리면 막는다(자체 설정 값) */
  public static final int LOGIN_MAX_FAILURES = 5;

  private AccessRules() {}

  /** 조회 기준 사업자. 관리자는 마지막으로 고른 사업자(없으면 소속), 운영자·고객은 소속 사업자(바꿀 수 없음). */
  public static String currentBusiness(Role role, String businessId, String selectedBusinessId) {
    return role == Role.ADMIN && selectedBusinessId != null ? selectedBusinessId : businessId;
  }

  /** 볼 수 있는 사업자. 관리자는 전체, 나머지는 소속 사업자만 */
  public static boolean canAccessBusiness(Role role, String ownBusinessId, String businessId) {
    return role == Role.ADMIN || ownBusinessId.equals(businessId);
  }

  /** 사업자를 바꿀 수 있는 역할(MY-004) */
  public static boolean canSwitchBusiness(Role role) {
    return role == Role.ADMIN;
  }

  /**
   * 사업자 안에서 볼 수 있는 발전소. 관리자는 전체, 운영자·고객은 담당(연결된) 발전소만.
   *
   * @param plantsInBusiness 사업자의 발전소(순서 유지)
   * @param assigned 계정에 연결된 발전소
   */
  public static List<String> visiblePlants(
      Role role, List<String> plantsInBusiness, Collection<String> assigned) {
    if (role == Role.ADMIN) return List.copyOf(plantsInBusiness);
    Set<String> allowed = Set.copyOf(assigned);
    return plantsInBusiness.stream().filter(allowed::contains).toList();
  }

  /** 실패 횟수가 한도에 닿았으면 로그인을 막는다. */
  public static boolean loginBlocked(long failures) {
    return failures >= LOGIN_MAX_FAILURES;
  }
}
