package dev.solarmonitoring.api.mlpe;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.mlpe.MlpeViews.Layout;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.mlpe.MlpeDraft;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.Cell;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.StringPath;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.Zone;
import dev.solarmonitoring.domain.mlpe.MlpeEditRules;
import java.util.ArrayList;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/**
 * MLPE 구성 편집 (EDIT-002). 관리자만. 저장하면 구역과 모듈을 통째로 바꾸고 모듈 번호를 M01부터 다시 매긴다. 모듈 정격은 그대로 둔다. 지난 계측은 모듈
 * 번호로 남아 있으므로, 배치를 바꾸면 같은 번호의 과거 값이 새 위치에 보인다.
 */
@Service
public class MlpeConfigService {

  private final AccessScope scope;
  private final MlpeRepository repo;
  private final TransactionTemplate tx;

  public MlpeConfigService(AccessScope scope, MlpeRepository repo, TransactionTemplate tx) {
    this.scope = scope;
    this.repo = repo;
    this.tx = tx;
  }

  public Layout config(String plantId) {
    require(plantId);
    return repo.layout(plantId).orElseThrow(MlpeConfigService::notFound);
  }

  public Layout save(String plantId, JsonNode body) {
    require(plantId);
    MlpeDraft draft = draft(body);
    String error = MlpeEditRules.checkDraft(draft);
    if (error != null) throw ApiException.invalid(error);
    var layout = MlpeEditRules.layoutOf(draft);
    tx.executeWithoutResult(s -> {
      if (!repo.lockLayout(plantId)) throw notFound();
      repo.replaceLayout(plantId, layout);
    });
    return repo.layout(plantId).orElseThrow(MlpeConfigService::notFound);
  }

  /** 관리자이고 볼 수 있는 발전소, MLPE가 있어야 한다 */
  private void require(String plantId) {
    Account me = scope.current();
    if (me.role() != Role.ADMIN) throw ApiException.forbidden();
    scope.requirePlant(me, plantId);
    if (!repo.hasLayout(plantId)) throw notFound();
  }

  private static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "MLPE_NOT_FOUND", "MLPE가 설치되지 않은 발전소입니다.");
  }

  /** 본문 → 편집 결과. 구역이 없거나 모양이 틀리면 400 */
  static MlpeDraft draft(JsonNode body) {
    JsonNode zones = body == null ? null : body.get("zones");
    JsonNode strings = body == null ? null : body.get("strings");
    if (zones == null
        || !zones.isArray()
        || strings == null
        || !strings.isArray()
        || zones.isEmpty()) throw ApiException.invalid("구역이 하나 이상 있어야 합니다.");
    List<Zone> zoneList = new ArrayList<>();
    for (JsonNode z : zones) {
      if (!z.isObject()) throw malformed();
      zoneList.add(
          new Zone(
              textOf(z.get("id")),
              textOf(z.get("name")),
              intOf(z.get("rows")),
              intOf(z.get("cols"))));
    }
    List<StringPath> stringList = new ArrayList<>();
    for (JsonNode s : strings) {
      JsonNode cells = s.isObject() ? s.get("cells") : null;
      if (cells == null || !cells.isArray()) throw malformed();
      List<Cell> cellList = new ArrayList<>();
      for (JsonNode c : cells) {
        if (!c.isObject()) throw malformed();
        cellList.add(new Cell(intOf(c.get("row")), intOf(c.get("col"))));
      }
      stringList.add(new StringPath(textOf(s.get("zoneId")), cellList));
    }
    return new MlpeDraft(zoneList, stringList);
  }

  private static ApiException malformed() {
    return ApiException.invalid("구성 형식이 올바르지 않습니다.");
  }

  private static String textOf(JsonNode n) {
    return n != null && n.isString() ? n.asString().strip() : null;
  }

  /** 정수가 아니면 -1(범위 검사에서 걸린다) */
  private static int intOf(JsonNode n) {
    return n != null && n.isIntegralNumber() && n.canConvertToInt() ? n.asInt() : -1;
  }
}
