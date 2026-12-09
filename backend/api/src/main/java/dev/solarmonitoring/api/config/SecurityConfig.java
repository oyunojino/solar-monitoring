package dev.solarmonitoring.api.config;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import dev.solarmonitoring.api.error.ApiError;
import jakarta.servlet.DispatcherType;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * 인증(AUTH-001). 액세스 토큰은 Authorization: Bearer JWT(HS256, 15분), 리프레시 토큰은 HttpOnly 쿠키. 세션은 쓰지 않는다.
 * /api/auth/** 와 헬스체크 말고는 모두 로그인이 필요하다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AuthProperties.class)
public class SecurityConfig {

  private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  @Bean
  SecretKey jwtKey(AuthProperties props) {
    byte[] bytes;
    if (props.jwtSecret() == null || props.jwtSecret().isBlank()) {
      bytes = new byte[32];
      new SecureRandom().nextBytes(bytes);
      log.warn("JWT_SECRET이 없어 임의 키를 만들었습니다. 다시 시작하면 발급한 토큰이 무효가 됩니다(로컬 전용).");
    } else {
      bytes = props.jwtSecret().getBytes(StandardCharsets.UTF_8);
      if (bytes.length < 32) throw new IllegalStateException("JWT_SECRET은 32바이트 이상이어야 합니다.");
    }
    return new SecretKeySpec(bytes, "HmacSHA256");
  }

  @Bean
  JwtEncoder jwtEncoder(SecretKey key) {
    return new NimbusJwtEncoder(new ImmutableSecret<>(key));
  }

  @Bean
  JwtDecoder jwtDecoder(SecretKey key) {
    return NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  SecurityFilterChain api(HttpSecurity http, AuthProperties props, JsonMapper json)
      throws Exception {
    var unauthorized = error(json, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "로그인이 필요합니다.");
    var forbidden = error(json, HttpStatus.FORBIDDEN, "FORBIDDEN", "권한이 없습니다.");
    http.csrf(c -> c.disable()) // 쿠키는 /api/auth에만 가고 SameSite=Lax. 나머지는 Bearer 토큰
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .cors(c -> c.configurationSource(cors(props)))
        .authorizeHttpRequests(a ->
            // SSE 같은 비동기 응답의 마무리 디스패치는 처음 요청에서 이미 인증했다.
            a.dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR)
                .permitAll()
                .requestMatchers("/api/auth/**", "/actuator/health/**", "/actuator/health")
                .permitAll()
                .anyRequest()
                .authenticated())
        .oauth2ResourceServer(
            o -> o.jwt(j -> {}).authenticationEntryPoint((req, res, e) -> unauthorized.write(res)))
        .exceptionHandling(e ->
            e.authenticationEntryPoint((req, res, ex) -> unauthorized.write(res))
                .accessDeniedHandler((req, res, ex) -> forbidden.write(res)));
    return http.build();
  }

  private static UrlBasedCorsConfigurationSource cors(AuthProperties props) {
    var config = new CorsConfiguration();
    config.setAllowedOrigins(props.corsAllowedOrigins());
    config.addAllowedMethod("*");
    config.addAllowedHeader("*");
    config.setAllowCredentials(true); // 리프레시 토큰 쿠키
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", config);
    return source;
  }

  private record ErrorWriter(int status, String body) {
    void write(jakarta.servlet.http.HttpServletResponse res) throws java.io.IOException {
      res.setStatus(status);
      res.setContentType(MediaType.APPLICATION_JSON_VALUE);
      res.setCharacterEncoding("UTF-8");
      res.getWriter().write(body);
    }
  }

  private static ErrorWriter error(
      JsonMapper json, HttpStatus status, String code, String message) {
    return new ErrorWriter(status.value(), json.writeValueAsString(new ApiError(code, message)));
  }

  /** 토큰 해시 등에 쓴다. */
  public static String base64Url(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
}
