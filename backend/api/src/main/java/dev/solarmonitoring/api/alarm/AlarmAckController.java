package dev.solarmonitoring.api.alarm;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.history.RecordRepository;
import dev.solarmonitoring.api.history.RecordViews.Alarm;
import dev.solarmonitoring.domain.alarm.AlarmRules;
import dev.solarmonitoring.domain.auth.Role;
import java.time.Clock;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 알람 확인·조치 (ALM-002). 관리자·운영자만 */
@RestController
public class AlarmAckController {

  public record AckRequest(String memo) {}

  private final AccessScope scope;
  private final RecordRepository repo;
  private final Clock clock;

  public AlarmAckController(AccessScope scope, RecordRepository repo, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.clock = clock;
  }

  @PostMapping("/api/alarms/{alarmId}/ack")
  public Alarm acknowledge(
      @PathVariable String alarmId, @RequestBody(required = false) AckRequest body) {
    Account account = scope.current();
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    long id = parseId(alarmId);
    Alarm alarm = repo.alarm(id).orElseThrow(AlarmAckController::notFound);
    scope.requirePlant(account, alarm.plantId());
    if (alarm.acknowledged()) throw already();
    String memo = AlarmRules.ackMemo(body == null ? null : body.memo());
    if (memo == null)
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_MEMO", "조치 내용을 500자 이내로 입력하세요.");
    // 동시에 확인하면 한 명만 기록된다.
    if (!repo.acknowledge(id, account.id(), memo, clock.instant())) throw already();
    return repo.alarm(id).orElseThrow(AlarmAckController::notFound);
  }

  private static long parseId(String id) {
    try {
      return Long.parseLong(id);
    } catch (NumberFormatException e) {
      throw notFound();
    }
  }

  private static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "ALARM_NOT_FOUND", "알람을 찾을 수 없습니다.");
  }

  private static ApiException already() {
    return new ApiException(HttpStatus.CONFLICT, "ALREADY_ACKNOWLEDGED", "이미 확인한 알람입니다.");
  }
}
