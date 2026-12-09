package dev.solarmonitoring.api.alarm;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.error.ApiException;
import java.time.Instant;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** 실시간 알람 (ALM-004). Server-Sent Events, 이벤트 이름은 alarm, id는 알람 ID */
@RestController
public class AlarmStreamController {

  private final AccessScope scope;
  private final AlarmStreamHub hub;

  public AlarmStreamController(AccessScope scope, AlarmStreamHub hub) {
    this.scope = scope;
    this.hub = hub;
  }

  @GetMapping(value = "/api/alarms/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter stream(
      @RequestParam(required = false) String businessId,
      @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
    var plants = scope.visiblePlantIds(scope.current(), businessId);
    if (plants == null) throw ApiException.forbidden();
    return hub.open(plants, parseId(lastEventId), tokenExpiresAt());
  }

  private static Long parseId(String id) {
    if (id == null || id.isBlank()) return null;
    try {
      return Long.parseLong(id.strip());
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static Instant tokenExpiresAt() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth instanceof JwtAuthenticationToken jwt && jwt.getToken().getExpiresAt() != null)
      return jwt.getToken().getExpiresAt();
    throw ApiException.unauthorized();
  }
}
