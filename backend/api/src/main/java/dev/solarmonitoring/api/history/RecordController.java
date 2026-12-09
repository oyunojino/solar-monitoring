package dev.solarmonitoring.api.history;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.history.RecordRepository.AlarmFilter;
import dev.solarmonitoring.api.history.RecordRepository.ControlFilter;
import dev.solarmonitoring.api.history.RecordViews.Alarm;
import dev.solarmonitoring.api.history.RecordViews.ControlRecord;
import dev.solarmonitoring.api.history.RecordViews.MyProfile;
import dev.solarmonitoring.api.history.RecordViews.Page;
import dev.solarmonitoring.api.history.RecordViews.Requester;
import dev.solarmonitoring.api.history.RecordViews.UnreadAlarmCount;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.alarm.AlarmLevel;
import dev.solarmonitoring.domain.alarm.AlarmType;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.period.PeriodRules;
import java.util.List;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 알람 이력·안 읽은 수·최근 알람, 제어 이력·요청자 (HIS-001), 마이페이지 (MY-002·003) */
@RestController
public class RecordController {

  static final int PAGE_SIZE = 20;
  static final int RECENT_DEFAULT = 10;
  static final int RECENT_MAX = 50;
  static final Set<String> CONTROL_RESULTS = Set.of("success", "completed", "failure", "timeout");

  private final AccessScope scope;
  private final RecordRepository repo;

  public RecordController(AccessScope scope, RecordRepository repo) {
    this.scope = scope;
    this.repo = repo;
  }

  @GetMapping("/api/alarms")
  public Page<Alarm> alarms(
      @RequestParam(required = false) String businessId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String plantId,
      @RequestParam(required = false) String type,
      @RequestParam(required = false) String level,
      @RequestParam(required = false) String ack,
      @RequestParam(required = false) String page) {
    var plants = listPlants(scope.current(), businessId, plantId);
    var range = range(from, to);
    var filter =
        new AlarmFilter(
            plants,
            range.start(),
            range.until(),
            codeOf(AlarmType.class, type),
            codeOf(AlarmLevel.class, level),
            "acked".equals(ack) ? Boolean.TRUE : "unacked".equals(ack) ? Boolean.FALSE : null);
    int p = pageOf(page);
    return new Page<>(
        repo.alarms(filter, (p - 1) * PAGE_SIZE, PAGE_SIZE), p, PAGE_SIZE, repo.alarmCount(filter));
  }

  @GetMapping("/api/alarms/unread-count")
  public UnreadAlarmCount unreadCount(@RequestParam(required = false) String businessId) {
    return repo.unreadCount(visible(scope.current(), businessId));
  }

  /** 확인하지 않은 알람 최신순 */
  @GetMapping("/api/alarms/recent")
  public List<Alarm> recent(
      @RequestParam(required = false) String businessId,
      @RequestParam(required = false) String limit) {
    int n = RECENT_DEFAULT;
    try {
      if (limit != null) n = Math.clamp(Integer.parseInt(limit), 1, RECENT_MAX);
    } catch (NumberFormatException e) {
      n = RECENT_DEFAULT;
    }
    var filter =
        new AlarmFilter(visible(scope.current(), businessId), null, null, null, null, false);
    return repo.alarms(filter, 0, n);
  }

  @GetMapping("/api/controls")
  public Page<ControlRecord> controls(
      @RequestParam(required = false) String businessId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String plantId,
      @RequestParam(required = false) String inverterId,
      @RequestParam(required = false) String requesterId,
      @RequestParam(required = false) String result,
      @RequestParam(required = false) String page) {
    var plants = listPlants(staff(), businessId, plantId);
    var range = range(from, to);
    var filter =
        new ControlFilter(
            plants,
            range.start(),
            range.until(),
            blankToNull(inverterId),
            blankToNull(requesterId),
            result != null && CONTROL_RESULTS.contains(result) ? result : null);
    int p = pageOf(page);
    return new Page<>(
        repo.controls(filter, (p - 1) * PAGE_SIZE, PAGE_SIZE),
        p,
        PAGE_SIZE,
        repo.controlCount(filter));
  }

  /** 조회 기준 사업자에서 볼 수 있는 발전소에 제어를 요청한 적이 있는 사용자 */
  @GetMapping("/api/controls/requesters")
  public List<Requester> requesters() {
    return repo.requesters(scope.visiblePlantIds(staff()));
  }

  @GetMapping("/api/me/profile")
  public MyProfile profile() {
    Account account = scope.current();
    var user = repo.user(account.id()).orElseThrow(ApiException::forbidden);
    var business = repo.business(account.currentBusinessId()).orElseThrow(ApiException::forbidden);
    return new MyProfile(
        new RecordViews.Account(
            user.loginId(), user.name(), user.role(), user.phone(), user.email(), business.name()),
        business);
  }

  /* ---------- 공통 ---------- */

  private Account staff() {
    Account account = scope.current();
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    return account;
  }

  private List<String> visible(Account account, String businessId) {
    var ids = scope.visiblePlantIds(account, businessId);
    if (ids == null) throw ApiException.forbidden();
    return ids;
  }

  /** 볼 수 있는 발전소. plantId가 있으면 그 발전소만(볼 수 없으면 403) */
  private List<String> listPlants(Account account, String businessId, String plantId) {
    var ids = visible(account, businessId);
    if (plantId == null || plantId.isBlank()) return ids;
    if (!ids.contains(plantId)) throw ApiException.forbidden();
    return List.of(plantId);
  }

  private static PeriodRules.Range range(String from, String to) {
    var r = PeriodRules.parseDateRange(from, to);
    if (r.error() == PeriodRules.DateRangeError.TOO_LONG)
      throw new ApiException(HttpStatus.BAD_REQUEST, "RANGE_TOO_LONG", "조회 기간은 최대 1년입니다.");
    if (r.error() != null)
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RANGE", "조회 기간이 올바르지 않습니다.");
    return r.range();
  }

  private static <E extends Enum<E> & Coded> String codeOf(Class<E> type, String code) {
    E e = code == null ? null : Coded.fromCode(type, code);
    return e == null ? null : e.code();
  }

  private static String blankToNull(String v) {
    return v == null || v.isBlank() ? null : v;
  }

  static int pageOf(String page) {
    try {
      return Math.max(1, Integer.parseInt(page));
    } catch (NumberFormatException | NullPointerException e) {
      return 1;
    }
  }
}
