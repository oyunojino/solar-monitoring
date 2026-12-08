package dev.solarmonitoring.api.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 인증 설정 (application.yaml의 auth).
 *
 * @param jwtSecret 액세스 토큰 서명 키(32바이트 이상). 비어 있으면 시작할 때 임의로 만든다(재시작하면 토큰이 무효가 됨, 로컬 전용)
 * @param cookieSecure 리프레시 토큰 쿠키에 Secure를 붙일지(HTTPS 운영에서 켠다)
 * @param corsAllowedOrigins 프론트 주소
 */
@ConfigurationProperties("auth")
public record AuthProperties(
    String jwtSecret, boolean cookieSecure, List<String> corsAllowedOrigins) {

  public AuthProperties {
    if (corsAllowedOrigins == null) corsAllowedOrigins = List.of();
  }
}
