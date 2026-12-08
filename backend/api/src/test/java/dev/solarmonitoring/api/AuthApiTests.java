package dev.solarmonitoring.api;

import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts;
import dev.solarmonitoring.api.error.ApiException;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.json.JsonMapper;

/** 시드 계정(admin, operator, customer / demo1234)으로 인증과 조회 범위를 확인한다. */
@SpringBootTest(properties = "auth.jwt-secret=test-secret-test-secret-test-secret-0123")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class AuthApiTests {

  @Autowired MockMvcTester mvc;
  @Autowired StringRedisTemplate redis;
  @Autowired JdbcTemplate jdbc;
  @Autowired JwtEncoder encoder;
  @Autowired AccessScope scope;
  @Autowired UserAccounts accounts;

  @BeforeEach
  @org.junit.jupiter.api.AfterEach
  void reset() {
    var keys = redis.keys("login-fail:*");
    if (keys != null && !keys.isEmpty()) redis.delete(keys);
    jdbc.update(
        "update app_user set selected_business_id = 'biz-gaon', active = true where id = 'u-admin'");
    jdbc.update("update app_user set active = true");
  }

  MvcTestResult login(String id, String pw) {
    return mvc.post()
        .uri("/api/auth/login")
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"loginId\":\"%s\",\"password\":\"%s\"}".formatted(id, pw))
        .exchange();
  }

  String token(MvcTestResult r) {
    return JsonMapper.shared()
        .readTree(r.getResponse().getContentAsByteArray())
        .get("accessToken")
        .asString();
  }

  static Cookie refreshCookie(MvcTestResult r) {
    return r.getResponse().getCookie("refresh_token");
  }

  MvcTestResult get(String uri, String token) {
    return mvc.get().uri(uri).header("Authorization", "Bearer " + token).exchange();
  }

  @Test
  void 로그인하면_액세스_토큰과_사용자_리프레시_쿠키를_준다() {
    var r = login("admin", "demo1234");
    assertThat(r).hasStatusOk().bodyJson().extractingPath("$.expiresIn").isEqualTo(900);
    assertThat(r)
        .bodyJson()
        .extractingPath("$.user")
        .isEqualTo(
            java.util.Map.of(
                "id", "u-admin", "name", "김관리", "role", "admin", "businessId", "biz-gaon"));
    String header = r.getResponse().getHeader("Set-Cookie");
    assertThat(header)
        .contains("refresh_token=", "HttpOnly", "SameSite=Lax", "Path=/api/auth", "Max-Age=604800")
        .doesNotContain("Secure");
    assertThat(get("/api/me", token(r)))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.role")
        .isEqualTo("admin");
  }

  @Test
  void 틀린_비밀번호_없는_아이디_빈_요청_비활성_계정은_401() {
    for (var r : List.of(login("admin", "wrong"), login("nobody", "demo1234"), login("", ""))) {
      assertThat(r)
          .hasStatus(401)
          .bodyJson()
          .extractingPath("$.code")
          .isEqualTo("INVALID_CREDENTIALS");
    }
    jdbc.update("update app_user set active = false where id = 'u-customer'");
    assertThat(login("customer", "demo1234")).hasStatus(401);
  }

  @Test
  void 같은_아이디로_5번_틀리면_429() {
    for (int i = 0; i < 5; i++) assertThat(login("operator", "wrong")).hasStatus(401);
    var blocked = login("operator", "demo1234");
    assertThat(blocked)
        .hasStatus(429)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("TOO_MANY_ATTEMPTS");
    assertThat(blocked.getResponse().getHeader("Retry-After")).isNotBlank();
    assertThat(login("admin", "demo1234")).hasStatusOk(); // 다른 아이디는 영향 없음
  }

  @Test
  void 성공하면_실패_횟수를_지운다() {
    for (int i = 0; i < 4; i++) login("customer", "wrong");
    assertThat(login("customer", "demo1234")).hasStatusOk();
    for (int i = 0; i < 4; i++) login("customer", "wrong");
    assertThat(login("customer", "demo1234")).hasStatusOk();
  }

  @Test
  void 토큰이_없거나_위조되거나_만료되면_401() {
    assertThat(mvc.get().uri("/api/me").exchange())
        .hasStatus(401)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("UNAUTHORIZED");
    assertThat(get("/api/me", "not-a-token")).hasStatus(401);
    var expired =
        encoder
            .encode(
                JwtEncoderParameters.from(
                    JwsHeader.with(MacAlgorithm.HS256).build(),
                    JwtClaimsSet.builder()
                        .subject("u-admin")
                        .issuedAt(Instant.now().minusSeconds(3600))
                        .expiresAt(Instant.now().minusSeconds(1800))
                        .build()))
            .getTokenValue();
    assertThat(get("/api/me", expired)).hasStatus(401);
  }

  @Test
  void 갱신하면_새_토큰을_주고_로그아웃하면_더_갱신할_수_없다() {
    var cookie = refreshCookie(login("operator", "demo1234"));
    var refreshed = mvc.post().uri("/api/auth/refresh").cookie(cookie).exchange();
    assertThat(refreshed).hasStatusOk().bodyJson().extractingPath("$.expiresIn").isEqualTo(900);
    var next = refreshCookie(refreshed);
    assertThat(next.getValue()).isNotEqualTo(cookie.getValue());
    assertThat(get("/api/me", token(refreshed))).hasStatusOk();

    // 이전 토큰은 30초 동안만 쓸 수 있다.
    String oldKey =
        redis.keys("refresh:*").stream()
            .filter(k -> redis.getExpire(k) != null && redis.getExpire(k) <= 30)
            .findFirst()
            .orElseThrow();
    assertThat(oldKey).isNotNull();

    var out = mvc.post().uri("/api/auth/logout").cookie(next).exchange();
    assertThat(out).hasStatus(204);
    assertThat(out.getResponse().getHeader("Set-Cookie")).contains("Max-Age=0");
    assertThat(mvc.post().uri("/api/auth/refresh").cookie(next).exchange())
        .hasStatus(401)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("UNAUTHORIZED");
    assertThat(mvc.post().uri("/api/auth/refresh").exchange()).hasStatus(401);
  }

  @Test
  void 관리자는_사업자를_바꾸고_다음_로그인에도_유지된다() {
    String admin = token(login("admin", "demo1234"));
    assertThat(get("/api/businesses", admin))
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$[*].id")
        .isEqualTo(List.of("biz-gaon", "biz-narae"));
    var switched =
        mvc.put()
            .uri("/api/me/business")
            .header("Authorization", "Bearer " + admin)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"businessId\":\"biz-narae\"}")
            .exchange();
    assertThat(switched)
        .hasStatusOk()
        .bodyJson()
        .extractingPath("$.businessId")
        .isEqualTo("biz-narae");
    assertThat(login("admin", "demo1234"))
        .bodyJson()
        .extractingPath("$.user.businessId")
        .isEqualTo("biz-narae");

    var bad =
        mvc.put()
            .uri("/api/me/business")
            .header("Authorization", "Bearer " + admin)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"businessId\":\"biz-none\"}")
            .exchange();
    assertThat(bad)
        .hasStatus(400)
        .bodyJson()
        .extractingPath("$.code")
        .isEqualTo("INVALID_BUSINESS");
  }

  @Test
  void 운영자와_고객은_소속_사업자만_보고_바꿀_수_없다() {
    String op = token(login("operator", "demo1234"));
    assertThat(get("/api/businesses", op))
        .bodyJson()
        .extractingPath("$[*].id")
        .isEqualTo(List.of("biz-gaon"));
    var r =
        mvc.put()
            .uri("/api/me/business")
            .header("Authorization", "Bearer " + op)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"businessId\":\"biz-gaon\"}")
            .exchange();
    assertThat(r).hasStatus(403).bodyJson().extractingPath("$.code").isEqualTo("FORBIDDEN");
    assertThat(get("/api/me", token(login("customer", "demo1234"))))
        .bodyJson()
        .extractingPath("$.businessId")
        .isEqualTo("biz-narae");
  }

  /** 토큰 인증 상태로 조회 범위를 계산한다. */
  List<String> visibleFor(String userId) {
    var jwt = Jwt.withTokenValue("t").header("alg", "HS256").subject(userId).build();
    SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
    try {
      return scope.visiblePlantIds(scope.current());
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  @Test
  void 조회_범위는_관리자_전체_운영자와_고객은_연결된_발전소() {
    assertThat(visibleFor("u-admin")).hasSize(7).contains("p-haessal1", "p-solmaru");
    assertThat(visibleFor("u-operator"))
        .containsExactlyInAnyOrder("p-haessal1", "p-haessal2", "p-deulnyeok", "p-baramgol");
    assertThat(visibleFor("u-customer")).containsExactlyInAnyOrder("p-narae1", "p-gangbyeon");

    var jwt = Jwt.withTokenValue("t").header("alg", "HS256").subject("u-customer").build();
    SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
    try {
      var me = scope.current();
      scope.requirePlant(me, "p-narae1");
      org.assertj.core.api.Assertions.assertThatThrownBy(() -> scope.requirePlant(me, "p-haessal1"))
          .isInstanceOf(ApiException.class);
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  @Test
  void 프론트_주소에서_오는_요청은_쿠키를_포함해_허용한다() {
    var r =
        mvc.options()
            .uri("/api/auth/refresh")
            .header("Origin", "http://localhost:3000")
            .header("Access-Control-Request-Method", "POST")
            .exchange();
    assertThat(r.getResponse().getHeader("Access-Control-Allow-Origin"))
        .isEqualTo("http://localhost:3000");
    assertThat(r.getResponse().getHeader("Access-Control-Allow-Credentials")).isEqualTo("true");
    var other =
        mvc.options()
            .uri("/api/auth/refresh")
            .header("Origin", "http://evil.example")
            .header("Access-Control-Request-Method", "POST")
            .exchange();
    assertThat(other).hasStatus(403);
  }
}
