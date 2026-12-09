package dev.solarmonitoring.api.plant;

import static dev.solarmonitoring.api.request.JsonFields.field;
import static dev.solarmonitoring.api.request.JsonFields.number;
import static dev.solarmonitoring.api.request.JsonFields.text;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.plant.PlantProfileViews.PlantProfile;
import dev.solarmonitoring.api.plant.PlantProfileViews.PlantProfileList;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.plant.ContractType;
import dev.solarmonitoring.domain.plant.GridType;
import dev.solarmonitoring.domain.plant.PlantDraft;
import dev.solarmonitoring.domain.plant.PlantInput;
import dev.solarmonitoring.domain.plant.PlantRules;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** 발전소 정보 조회·등록·수정 (PLNT-001 ~ 003). 조회는 볼 수 있는 발전소, 등록·수정은 관리자만. */
@Service
public class PlantProfileService {

  private final AccessScope scope;
  private final PlantProfileRepository repo;
  private final TransactionTemplate tx;
  private final Clock clock;

  public PlantProfileService(
      AccessScope scope, PlantProfileRepository repo, TransactionTemplate tx, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.tx = tx;
    this.clock = clock;
  }

  /** 목록·검색: 이름(포함)과 시·도, 이름순. 시·도 선택지는 검색과 상관없이 볼 수 있는 발전소 전체에서 */
  public PlantProfileList list(String businessId, String q, String province) {
    List<String> ids = scope.visiblePlantIds(scope.current(), businessId);
    if (ids == null) throw ApiException.forbidden();
    String query = q == null ? "" : q.strip();
    String prov = province == null ? "" : province;
    var items =
        repo.profiles(ids).stream()
            .filter(p -> query.isEmpty() || p.name().contains(query))
            .filter(p -> prov.isEmpty() || PlantRules.provinceOf(p.region()).equals(prov))
            .toList();
    var provinces =
        repo.regions(ids).stream().map(PlantRules::provinceOf).distinct().sorted().toList();
    return new PlantProfileList(items, provinces);
  }

  public PlantProfile get(String plantId) {
    scope.requirePlant(scope.current(), plantId);
    return repo.profile(plantId).orElseThrow(ApiException::plantNotFound);
  }

  /** 등록: 관리자가 볼 수 있는 사업자에 */
  public PlantProfile create(String businessId, JsonNode body) {
    Account me = scope.current();
    if (me.role() != Role.ADMIN || businessId == null || !scope.canAccessBusiness(me, businessId))
      throw ApiException.forbidden();
    PlantDraft draft = draft(body);
    String id =
        tx.execute(s -> {
          repo.lockNames();
          PlantInput v = check(draft, null);
          return repo.insert(businessId, v);
        });
    return repo.profile(id).orElseThrow(ApiException::plantNotFound);
  }

  /** 수정: 관리자만. 시·도가 바뀌면 좌표도 바꾼다 */
  public PlantProfile update(String plantId, JsonNode body) {
    Account me = scope.current();
    if (me.role() != Role.ADMIN) throw ApiException.forbidden();
    scope.requirePlant(me, plantId);
    PlantDraft draft = draft(body);
    tx.executeWithoutResult(s -> {
      repo.lockNames();
      PlantInput v = check(draft, plantId);
      String before =
          repo.profile(plantId).map(PlantProfile::region).orElseThrow(ApiException::plantNotFound);
      boolean moved = !PlantRules.provinceOf(before).equals(PlantRules.provinceOf(v.region()));
      repo.update(plantId, v, moved);
    });
    return repo.profile(plantId).orElseThrow(ApiException::plantNotFound);
  }

  private PlantInput check(PlantDraft draft, String exceptId) {
    LocalDate today = clock.instant().atZone(Kst.ZONE).toLocalDate();
    var checked = PlantRules.check(draft, today, repo.namesExcept(exceptId));
    if (!checked.ok()) throw ApiException.invalid(checked.errors());
    return checked.value();
  }

  /** 본문 → 검사용 입력. 연계는 "low"가 아니면 고압, 계약은 "spot"이 아니면 고정가격(가짜 API와 같다) */
  static PlantDraft draft(JsonNode body) {
    JsonNode contract = field(body, "contract");
    return PlantDraft.fromRequest(
        text(body, "name"),
        text(body, "region"),
        number(body, "capacityKw"),
        text(body, "installedOn"),
        "low".equals(text(body, "gridType")) ? GridType.LOW : GridType.HIGH,
        "spot".equals(text(contract, "type")) ? ContractType.SPOT : ContractType.FIXED,
        number(contract, "unitPrice"),
        number(contract, "recWeight"));
  }
}
