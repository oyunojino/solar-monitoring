package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.control.ControlRepository.InverterRow;
import dev.solarmonitoring.api.control.ControlRepository.RequestRow;
import dev.solarmonitoring.api.control.ControlViews.ControlRequest;
import dev.solarmonitoring.api.control.ControlViews.ControlRequestBody;
import dev.solarmonitoring.api.control.ControlViews.InverterControlStatus;
import dev.solarmonitoring.api.control.ControlViews.InverterStrings;
import dev.solarmonitoring.api.control.ControlViews.IvScan;
import dev.solarmonitoring.api.control.ControlViews.PlantControl;
import dev.solarmonitoring.api.control.ControlViews.ScanInfo;
import dev.solarmonitoring.api.control.ControlViews.StringInfo;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.control.ControlCommand;
import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.domain.control.IvScanRules;
import dev.solarmonitoring.domain.monitoring.CommStatus;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 제어·기동정지 (CTL-006, IVS-005), IV 스캔 (IVS-006~008) 요청.
 *
 * <ul>
 *   <li>관리자·운영자만, 볼 수 있는 발전소의 인버터만
 *   <li>통신 비정상이면 막는다(INVERTER_OLD). 처리 중인 요청(제어·기동정지·스캔 중 하나라도)이 있으면 막는다(CONTROL_PENDING). 인버터 행을
 *       잠그고 확인해 동시에 요청해도 하나만 남는다.
 *   <li>요청을 남긴 뒤 control-commands로 명령을 보낸다. 보내지면 제어는 sending이 된다. 결과는 ControlResultListener가, 시간초과는
 *       ControlTimeouts가 기록한다.
 * </ul>
 */
@Service
public class ControlService {

  private static final Logger log = LoggerFactory.getLogger(ControlService.class);

  private final AccessScope scope;
  private final ControlRepository repo;
  private final ControlScreenService screen;
  private final KafkaTemplate<String, String> kafka;
  private final TransactionTemplate tx;
  private final JsonMapper json;
  private final Clock clock;

  public ControlService(
      AccessScope scope,
      ControlRepository repo,
      ControlScreenService screen,
      KafkaTemplate<String, String> kafka,
      TransactionTemplate tx,
      JsonMapper json,
      Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.screen = screen;
    this.kafka = kafka;
    this.tx = tx;
    this.json = json;
    this.clock = clock;
  }

  /** 요청 대상 인버터와 지금 상태 */
  private record Target(InverterRow inverter, PlantControl plant, InverterControlStatus status) {
    boolean commOk() {
      return CommStatus.NORMAL.code().equals(status.commStatus());
    }
  }

  private InverterRow inverter(Account account, String inverterId) {
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    var inv =
        (inverterId == null ? java.util.Optional.<InverterRow>empty() : repo.inverter(inverterId))
            .orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, "INVERTER_NOT_FOUND", "인버터를 찾을 수 없습니다."));
    scope.requirePlant(account, inv.plantId());
    return inv;
  }

  private Target target(Account account, String inverterId, Instant now) {
    var inv = inverter(account, inverterId);
    var plant = screen.screen(inv.plantId(), now);
    var status =
        plant.inverters().stream()
            .filter(i -> i.id().equals(inv.id()))
            .findFirst()
            .orElseThrow(ApiException::plantNotFound);
    return new Target(inv, plant, status);
  }

  private static ApiException conflict(String code, String message) {
    return new ApiException(HttpStatus.CONFLICT, code, message);
  }

  private static ApiException invalidSetting(String message) {
    return new ApiException(
        HttpStatus.BAD_REQUEST,
        "INVALID_SETTING",
        message == null ? "설정값이 허용 범위를 벗어났습니다." : message);
  }

  /** 제어·기동정지 요청 (CTL-006, IVS-005) */
  public ControlRequest requestControl(Account account, ControlRequestBody body) {
    Instant now = clock.instant();
    var t = target(account, body.inverterId(), now);
    if (!t.commOk()) throw conflict("INVERTER_OLD", "통신 비정상(OLD) 인버터는 제어를 요청할 수 없습니다.");
    if (t.status().pending() != null || t.status().pendingScan() != null)
      throw conflict("CONTROL_PENDING", "처리 중인 제어 요청이 있습니다.");
    ControlItem item = Coded.fromCode(ControlItem.class, body.item());
    if (item == null || item == ControlItem.IV_SCAN) throw invalidSetting("제어 항목이 올바르지 않습니다.");
    ControlSetting setting = null;
    if (item == ControlItem.INVERTER_START || item == ControlItem.INVERTER_STOP) {
      if (body.setting() != null && !body.setting().isNull())
        throw invalidSetting("기동·정지에는 설정값이 없습니다.");
      var blocks = IvScanRules.actionBlockReasons(true, t.status().stopped(), false, List.of());
      String reason = item == ControlItem.INVERTER_START ? blocks.start() : blocks.stop();
      if (reason != null) throw conflict("INVALID_STATE", reason);
    } else {
      setting = ControlSetting.of(flat(body.setting()));
      if (setting == null) throw invalidSetting("설정값이 제어 항목과 맞지 않습니다.");
      var v = ControlRules.validate(item, setting, t.status().activeKw());
      if (!v.ok()) throw invalidSetting(v.message());
      setting = v.setting();
    }
    var row = create(t, account, item, setting, now, "처리 중인 제어 요청이 있습니다.");
    return screen.controlView(row);
  }

  /** IV 스캔 요청 (IVS-006). 통신 정상, 운전 중, 일사량 300 W/m² 이상, 정지 명령 상태가 아닐 때 */
  public IvScan requestScan(Account account, String inverterId) {
    Instant now = clock.instant();
    var t = target(account, inverterId, now);
    if (!t.commOk()) throw conflict("INVERTER_OLD", "통신 비정상(OLD) 인버터는 IV 스캔을 요청할 수 없습니다.");
    if (t.status().pending() != null || t.status().pendingScan() != null)
      throw conflict("CONTROL_PENDING", "처리 중인 요청이 있습니다.");
    var conditions =
        IvScanRules.conditions(true, t.status().dcCurrentA(), t.plant().irradianceWm2());
    String reason =
        IvScanRules.actionBlockReasons(true, t.status().stopped(), false, conditions).scan();
    if (reason != null) throw conflict("SCAN_CONDITIONS", reason);
    var row = create(t, account, ControlItem.IV_SCAN, null, now, "처리 중인 요청이 있습니다.");
    return ControlScreenService.scanView(row);
  }

  /** 인버터를 잠그고 처리 중인 요청이 없을 때만 남긴 뒤 명령을 보낸다. */
  private RequestRow create(
      Target t,
      Account account,
      ControlItem item,
      ControlSetting setting,
      Instant now,
      String pendingMessage) {
    String settingJson = setting == null ? null : json.writeValueAsString(settingNode(setting));
    RequestRow row;
    try {
      row =
          tx.execute(s -> {
            repo.lockInverter(t.inverter().id());
            if (repo.busy(t.inverter().id())) throw conflict("CONTROL_PENDING", pendingMessage);
            return repo.insert(
                t.inverter().plantId(),
                t.inverter().id(),
                account.id(),
                item.code(),
                settingJson,
                now);
          });
    } catch (DuplicateKeyException e) {
      throw conflict("CONTROL_PENDING", pendingMessage);
    }
    send(row, setting);
    return row;
  }

  private void send(RequestRow row, ControlSetting setting) {
    var command =
        new ControlCommand(
            row.id(),
            row.plantId(),
            row.deviceId(),
            row.item(),
            setting == null ? null : setting.flat(),
            row.requestedAt());
    kafka
        .send(ControlCommand.TOPIC, row.plantId(), json.writeValueAsString(command))
        .whenComplete((res, e) -> {
          if (e != null) {
            log.warn("명령 전송 실패 {}: {}", row.id(), e.getMessage());
          } else if (!row.scan()) {
            repo.markSending(row.id());
          }
        });
  }

  /** 제어 요청 진행. 요청한 사람만 볼 수 있다. */
  public ControlRequest control(Account account, String id) {
    var row = own(account, id, false, "CONTROL_NOT_FOUND", "제어 요청을 찾을 수 없습니다.");
    return screen.controlView(row);
  }

  /** IV 스캔 진행. 요청한 사람만 볼 수 있다. */
  public IvScan scan(Account account, String id) {
    var row = own(account, id, true, "SCAN_NOT_FOUND", "IV 스캔 요청을 찾을 수 없습니다.");
    return ControlScreenService.scanView(row);
  }

  private RequestRow own(Account account, String id, boolean scan, String code, String message) {
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    long n;
    try {
      n = Long.parseLong(id);
    } catch (NumberFormatException e) {
      throw new ApiException(HttpStatus.NOT_FOUND, code, message);
    }
    return repo.request(n)
        .filter(r -> r.scan() == scan && r.requestedBy().equals(account.id()))
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, code, message));
  }

  /** 스트링 정보와 마지막으로 완료된 스캔의 IV 포인트 (IVS-007·008) */
  public InverterStrings strings(Account account, String inverterId) {
    var inv = inverter(account, inverterId);
    var scan = repo.latestScan(inv.id()).orElse(null);
    List<StringInfo> strings = new ArrayList<>();
    if (scan != null) {
      for (var s : scan.strings()) {
        strings.add(
            new StringInfo(
                IvScanRules.plantStringLabel(s.plantStringNo()),
                IvScanRules.stringLabel(s.stringNo()),
                json.readTree(s.points())));
      }
    } else {
      for (int k = 1; k <= IvScanRules.STRINGS_PER_INVERTER; k++) {
        strings.add(
            new StringInfo(
                IvScanRules.plantStringLabel(IvScanRules.plantStringNo(inv.seq(), k)),
                IvScanRules.stringLabel(k),
                json.createArrayNode()));
      }
    }
    return new InverterStrings(
        inv.id(),
        scan == null
            ? null
            : new ScanInfo(String.valueOf(scan.id()), scan.scannedAt(), scan.irradianceWm2()),
        strings);
  }

  /** 요청 본문의 설정값을 펼친 모양으로. 모양이 틀리면 null */
  static ControlSetting.Flat flat(JsonNode node) {
    if (node == null || !node.isObject()) return null;
    JsonNode kind = node.get("kind");
    JsonNode value = node.get("value");
    JsonNode mode = node.get("mode");
    if (kind == null || !kind.isString()) return null;
    if (value != null && !value.isNull() && !value.isNumber()) return null;
    if (mode != null && !mode.isNull() && !mode.isString()) return null;
    return new ControlSetting.Flat(
        kind.asString(),
        value == null || value.isNull() ? null : value.asDouble(),
        mode == null || mode.isNull() ? null : mode.asString());
  }

  /** 저장·응답용 JSON. 쓰지 않는 칸은 넣지 않는다({"kind":"mppt"}). */
  private ObjectNode settingNode(ControlSetting setting) {
    var f = setting.flat();
    ObjectNode node = json.createObjectNode().put("kind", f.kind());
    if (f.mode() != null) node.put("mode", f.mode());
    if (f.value() != null) node.put("value", f.value());
    return node;
  }
}
