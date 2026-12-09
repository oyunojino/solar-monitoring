package dev.solarmonitoring.api.device;

import static dev.solarmonitoring.api.request.JsonFields.number;
import static dev.solarmonitoring.api.request.JsonFields.text;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.device.DeviceRepository.Device;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.NumberText;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import dev.solarmonitoring.domain.equipment.DeviceType;
import java.time.Clock;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** 설비 등록·연결·목록 (DEV-001 ~ 003). 모두 관리자만. */
@Service
public class DeviceService {

  private final AccessScope scope;
  private final DeviceRepository repo;
  private final TransactionTemplate tx;
  private final Clock clock;

  public DeviceService(
      AccessScope scope, DeviceRepository repo, TransactionTemplate tx, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.tx = tx;
    this.clock = clock;
  }

  /** 그 발전소에 연결된 설비 + 미연결 설비. 모르는 type·link 값은 조건 없음 */
  public List<Device> list(String plantId, String type, String link) {
    requireAdminPlant(plantId);
    DeviceType t = type == null ? null : Coded.fromCode(DeviceType.class, type);
    String l = "linked".equals(link) || "unlinked".equals(link) ? link : null;
    return repo.list(plantId, t == null ? null : t.code(), l);
  }

  /** 등록: 미연결로 */
  public Device create(JsonNode body) {
    requireAdmin();
    String typeText = text(body, "type");
    DeviceType type = typeText == null ? null : Coded.fromCode(DeviceType.class, typeText);
    if (type == null) throw ApiException.invalid("설비 종류를 고르세요.");
    var checked =
        DeviceRules.check(type, text(body, "model"), NumberText.of(number(body, "ratedKw")));
    if (!checked.ok()) throw ApiException.invalid(checked.errors());
    String id = repo.insert(checked.value());
    return repo.find(id).orElseThrow(DeviceService::notFound);
  }

  /** 연결. 다른 발전소에 연결된 설비는 먼저 해제해야 한다(409). 같은 발전소면 그대로 */
  public Device link(String deviceId, JsonNode body) {
    String plantId = text(body, "plantId");
    requireAdminPlant(plantId == null ? "" : plantId);
    tx.executeWithoutResult(s -> {
      repo.lockPlant(plantId);
      var current = repo.lockDevice(deviceId).orElseThrow(DeviceService::notFound);
      if (current.isEmpty()) repo.link(deviceId, plantId);
      else if (!current.get().equals(plantId))
        throw new ApiException(
            HttpStatus.CONFLICT, "ALREADY_LINKED", "다른 발전소에 연결된 설비입니다. 먼저 연결을 해제하세요.");
    });
    return repo.find(deviceId).orElseThrow(DeviceService::notFound);
  }

  /** 해제. 연결된 발전소를 관리자가 볼 수 있어야 한다 */
  public Device unlink(String deviceId) {
    Account me = requireAdmin();
    Device device = repo.find(deviceId).orElseThrow(DeviceService::notFound);
    if (device.plantId() == null) return device;
    scope.requirePlant(me, device.plantId());
    tx.executeWithoutResult(s -> {
      repo.lockPlant(device.plantId());
      var current = repo.lockDevice(deviceId).orElseThrow(DeviceService::notFound);
      if (current.isPresent()) repo.unlink(deviceId, clock.instant());
    });
    return repo.find(deviceId).orElseThrow(DeviceService::notFound);
  }

  private Account requireAdmin() {
    Account me = scope.current();
    if (me.role() != Role.ADMIN) throw ApiException.forbidden();
    return me;
  }

  /** 관리자이고, 없는 발전소면 404, 볼 수 없는 발전소면 403 */
  private void requireAdminPlant(String plantId) {
    scope.requirePlant(requireAdmin(), plantId);
  }

  static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "DEVICE_NOT_FOUND", "설비를 찾을 수 없습니다.");
  }
}
