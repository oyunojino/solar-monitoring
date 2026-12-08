package dev.solarmonitoring.api.auth;

import dev.solarmonitoring.domain.auth.AccessRules;
import java.time.Clock;
import java.time.Instant;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/** 액세스 토큰(JWT, 15분) 발급. sub는 사용자 ID, role은 역할 */
@Component
public class AccessTokens {

  static final String ISSUER = "solar-monitoring";

  private final JwtEncoder encoder;
  private final Clock clock;

  public AccessTokens(JwtEncoder encoder, Clock clock) {
    this.encoder = encoder;
    this.clock = clock;
  }

  public String issue(UserAccounts.Account account) {
    Instant now = clock.instant();
    var claims =
        JwtClaimsSet.builder()
            .issuer(ISSUER)
            .subject(account.id())
            .claim("role", account.role().code())
            .issuedAt(now)
            .expiresAt(now.plus(AccessRules.ACCESS_TOKEN_TTL))
            .build();
    var header = JwsHeader.with(MacAlgorithm.HS256).build();
    return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
  }

  public static long expiresInSeconds() {
    return AccessRules.ACCESS_TOKEN_TTL.toSeconds();
  }
}
