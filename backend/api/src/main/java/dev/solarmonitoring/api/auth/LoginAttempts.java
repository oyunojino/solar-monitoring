package dev.solarmonitoring.api.auth;

import dev.solarmonitoring.domain.auth.AccessRules;
import java.util.Locale;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/** 로그인 실패 횟수({@code login-fail:{아이디}}). 첫 실패부터 10분 안에 5번 틀리면 남은 시간 동안 막는다. 성공하면 지운다. */
@Component
public class LoginAttempts {

  private final StringRedisTemplate redis;

  public LoginAttempts(StringRedisTemplate redis) {
    this.redis = redis;
  }

  /** 막혀 있으면 남은 초, 아니면 0 */
  public long blockedSeconds(String loginId) {
    String v = redis.opsForValue().get(key(loginId));
    if (v == null || !AccessRules.loginBlocked(Long.parseLong(v))) return 0;
    Long ttl = redis.getExpire(key(loginId));
    return ttl == null || ttl < 1 ? 1 : ttl;
  }

  public void fail(String loginId) {
    Long n = redis.opsForValue().increment(key(loginId));
    if (n != null && n == 1) redis.expire(key(loginId), AccessRules.LOGIN_FAILURE_WINDOW);
  }

  public void reset(String loginId) {
    redis.delete(key(loginId));
  }

  static String key(String loginId) {
    return "login-fail:" + loginId.toLowerCase(Locale.ROOT);
  }
}
