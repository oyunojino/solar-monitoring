package dev.solarmonitoring.api.auth;

import dev.solarmonitoring.api.config.SecurityConfig;
import dev.solarmonitoring.domain.auth.AccessRules;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Optional;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * 리프레시 토큰. 임의의 256비트 값이며 Redis에는 해시만 둔다({@code refresh:{sha256}} → 사용자 ID, 7일).
 *
 * <p>갱신할 때마다 새 토큰으로 바꾼다(회전). 이전 토큰은 여러 탭이 동시에 갱신해도 실패하지 않도록 30초 동안만 더 쓸 수 있다.
 */
@Component
public class RefreshTokens {

  static final Duration ROTATION_GRACE = Duration.ofSeconds(30);

  private final StringRedisTemplate redis;
  private final SecureRandom random = new SecureRandom();

  public RefreshTokens(StringRedisTemplate redis) {
    this.redis = redis;
  }

  /** 새 토큰을 만들어 저장하고 원문을 돌려준다. */
  public String issue(String userId) {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String token = SecurityConfig.base64Url(bytes);
    redis.opsForValue().set(key(token), userId, AccessRules.REFRESH_TOKEN_TTL);
    return token;
  }

  /** 토큰의 사용자. 없거나 만료되면 비어 있다. */
  public Optional<String> userOf(String token) {
    if (token == null || token.isBlank()) return Optional.empty();
    return Optional.ofNullable(redis.opsForValue().get(key(token)));
  }

  /** 이전 토큰을 곧 만료되게 하고 새 토큰을 발급한다. */
  public String rotate(String oldToken, String userId) {
    redis.expire(key(oldToken), ROTATION_GRACE);
    return issue(userId);
  }

  public void revoke(String token) {
    if (token != null && !token.isBlank()) redis.delete(key(token));
  }

  static String key(String token) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
      return "refresh:" + SecurityConfig.base64Url(hash);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
