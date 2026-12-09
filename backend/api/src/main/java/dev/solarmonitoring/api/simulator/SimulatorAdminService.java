package dev.solarmonitoring.api.simulator;

import static dev.solarmonitoring.api.request.JsonFields.field;
import static dev.solarmonitoring.api.request.JsonFields.text;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimInjectionRecord;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimPlant;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimulatorStatus;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.NumberText;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.simulator.InjectionType;
import dev.solarmonitoring.domain.simulator.SimulatorRules;
import dev.solarmonitoring.domain.simulator.SimulatorRules.TargetKind;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** 시뮬레이터 설정·시작·정지·이상 주입 (SIM-001 ~ 003). 관리자만. 값은 DB에 두고 시뮬레이터가 읽어 반영한다(설정·주입은 1분 안, 제어 응답은 바로). */
@Service
public class SimulatorAdminService {

  static final Set<String> WEATHERS = Set.of("auto", "맑음", "구름많음", "흐림", "비");

  private final AccessScope scope;
  private final SimulatorRepository repo;
  private final TransactionTemplate tx;
  private final Clock clock;

  public SimulatorAdminService(
      AccessScope scope, SimulatorRepository repo, TransactionTemplate tx, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.tx = tx;
    this.clock = clock;
  }

  /** 사업자의 발전소 상태(이름순) */
  public SimulatorStatus status(String businessId) {
    return new SimulatorStatus(
        (int) SimulatorRules.DATA_INTERVAL.toSeconds(), repo.plants(businessPlants(businessId)));
  }

  public SimPlant setWeather(String plantId, JsonNode body) {
    requirePlant(plantId);
    String weather = text(body, "weather");
    if (weather == null || !WEATHERS.contains(weather)) throw ApiException.invalid("날씨 조건을 고르세요.");
    tx.executeWithoutResult(s -> {
      repo.lockSim(plantId);
      repo.setWeather(plantId, weather);
    });
    return repo.plant(plantId).orElseThrow(ApiException::plantNotFound);
  }

  public SimPlant setRunning(String plantId, boolean running) {
    requirePlant(plantId);
    tx.executeWithoutResult(s -> {
      repo.lockSim(plantId);
      repo.setRunning(plantId, running, clock.instant());
    });
    return repo.plant(plantId).orElseThrow(ApiException::plantNotFound);
  }

  /** 사업자의 발전소 주입 이력(최신순) */
  public List<SimInjectionRecord> injections(String businessId) {
    return repo.injections(businessPlants(businessId), clock.instant());
  }

  /** 주입. 정지 중이거나 같은 대상에 진행 중인 주입이 있으면 409 */
  public SimInjectionRecord inject(JsonNode body) {
    String plantId = text(body, "plantId");
    Account me = requirePlant(plantId == null ? "" : plantId);

    JsonNode target = field(body, "target");
    TargetKind kind = kind(text(target, "kind"));
    String deviceId = null;
    if (kind == TargetKind.INVERTER) {
      JsonNode seq = field(target, "inverter");
      deviceId =
          seq != null && seq.isIntegralNumber() && seq.canConvertToInt()
              ? repo.inverterAt(plantId, seq.asInt()).orElse(null)
              : null;
      if (deviceId == null) kind = null;
    }
    if (kind == null) throw ApiException.invalid("주입 대상을 고르세요.");

    String typeText = text(body, "type");
    InjectionType type = typeText == null ? null : Coded.fromCode(InjectionType.class, typeText);
    if (type == null || !SimulatorRules.typesFor(kind).contains(type))
      throw ApiException.invalid("대상에 맞는 유형을 고르세요.");

    JsonNode minutes = field(body, "minutes");
    var duration =
        SimulatorRules.checkDuration(
            minutes != null && minutes.isString()
                ? minutes.asString()
                : NumberText.of(minutes != null && minutes.isNumber() ? minutes.asDouble() : null));
    if (!duration.ok()) throw ApiException.invalid(duration.error());

    String device = deviceId;
    long id =
        tx.execute(s -> {
          if (!repo.lockSim(plantId))
            throw new ApiException(HttpStatus.CONFLICT, "SIMULATOR_STOPPED", "시뮬레이터를 먼저 시작하세요.");
          Instant now = clock.instant();
          if (repo.injecting(plantId, device, now))
            throw new ApiException(
                HttpStatus.CONFLICT,
                "INJECTION_IN_PROGRESS",
                "이 대상에 진행 중인 주입이 있습니다. 끝난 뒤 다시 시도하세요.");
          return repo.insertInjection(
              plantId,
              device,
              type.code(),
              now,
              now.plus(Duration.ofMinutes(duration.minutes())),
              me.id());
        });
    return repo.injection(id, clock.instant());
  }

  private static TargetKind kind(String code) {
    if ("rtu".equals(code)) return TargetKind.RTU;
    if ("inverter".equals(code)) return TargetKind.INVERTER;
    return null;
  }

  private Account requireAdmin() {
    Account me = scope.current();
    if (me.role() != Role.ADMIN) throw ApiException.forbidden();
    return me;
  }

  /** 관리자이고, 없는 발전소면 404, 볼 수 없는 발전소면 403 */
  private Account requirePlant(String plantId) {
    Account me = requireAdmin();
    scope.requirePlant(me, plantId);
    return me;
  }

  private List<String> businessPlants(String businessId) {
    var ids = scope.visiblePlantIds(requireAdmin(), businessId);
    if (ids == null) throw ApiException.forbidden();
    return ids;
  }
}
