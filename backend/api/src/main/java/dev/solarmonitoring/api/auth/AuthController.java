package dev.solarmonitoring.api.auth;

import dev.solarmonitoring.api.config.AuthProperties;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.error.ApiExceptionHandler.RetryAfterException;
import dev.solarmonitoring.domain.auth.AccessRules;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 로그인, 토큰 갱신, 로그아웃 (AUTH-001) */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

  static final String COOKIE = "refresh_token";
  static final String COOKIE_PATH = "/api/auth";

  /** 없는 아이디도 비밀번호 확인과 같은 시간이 걸리게 한다(아이디 존재 여부를 숨김). */
  private final String dummyHash;

  private final UserAccounts accounts;
  private final PasswordEncoder passwords;
  private final AccessTokens accessTokens;
  private final RefreshTokens refreshTokens;
  private final LoginAttempts attempts;
  private final AuthProperties props;

  public AuthController(
      UserAccounts accounts,
      PasswordEncoder passwords,
      AccessTokens accessTokens,
      RefreshTokens refreshTokens,
      LoginAttempts attempts,
      AuthProperties props) {
    this.accounts = accounts;
    this.passwords = passwords;
    this.accessTokens = accessTokens;
    this.refreshTokens = refreshTokens;
    this.attempts = attempts;
    this.props = props;
    this.dummyHash = passwords.encode("not-a-real-password");
  }

  public record LoginRequest(String loginId, String password) {}

  public record TokenResponse(String accessToken, long expiresIn) {}

  public record LoginResponse(String accessToken, long expiresIn, UserAccounts.Me user) {}

  @PostMapping("/login")
  public ResponseEntity<LoginResponse> login(@RequestBody(required = false) LoginRequest body) {
    String loginId = body == null || body.loginId() == null ? "" : body.loginId().trim();
    String password = body == null || body.password() == null ? "" : body.password();
    if (loginId.isEmpty() || password.isEmpty()) throw invalidCredentials();

    long blocked = attempts.blockedSeconds(loginId);
    if (blocked > 0) {
      long minutes = Math.max(1, (blocked + 59) / 60);
      throw new RetryAfterException(
          "TOO_MANY_ATTEMPTS", "로그인 시도가 너무 많습니다. " + minutes + "분 후 다시 시도하세요.", blocked);
    }

    var account = accounts.byLoginId(loginId).orElse(null);
    boolean ok =
        passwords.matches(password, account != null ? account.passwordHash() : dummyHash)
            && account != null
            && account.active();
    if (!ok) {
      attempts.fail(loginId);
      throw invalidCredentials();
    }
    attempts.reset(loginId);
    String refresh = refreshTokens.issue(account.id());
    return ResponseEntity.ok()
        .header(HttpHeaders.SET_COOKIE, cookie(refresh, AccessRules.REFRESH_TOKEN_TTL).toString())
        .body(
            new LoginResponse(
                accessTokens.issue(account), AccessTokens.expiresInSeconds(), account.me()));
  }

  @PostMapping("/refresh")
  public ResponseEntity<TokenResponse> refresh(
      @CookieValue(name = COOKIE, required = false) String token) {
    var account =
        refreshTokens
            .userOf(token)
            .flatMap(accounts::byId)
            .filter(UserAccounts.Account::active)
            .orElseThrow(ApiException::unauthorized);
    String next = refreshTokens.rotate(token, account.id());
    return ResponseEntity.ok()
        .header(HttpHeaders.SET_COOKIE, cookie(next, AccessRules.REFRESH_TOKEN_TTL).toString())
        .body(new TokenResponse(accessTokens.issue(account), AccessTokens.expiresInSeconds()));
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(@CookieValue(name = COOKIE, required = false) String token) {
    refreshTokens.revoke(token);
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString())
        .build();
  }

  private ResponseCookie cookie(String value, Duration maxAge) {
    return ResponseCookie.from(COOKIE, value)
        .httpOnly(true)
        .secure(props.cookieSecure())
        .sameSite("Lax")
        .path(COOKIE_PATH)
        .maxAge(maxAge)
        .build();
  }

  private static ApiException invalidCredentials() {
    return new ApiException(
        HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "아이디 또는 비밀번호가 올바르지 않습니다.");
  }
}
