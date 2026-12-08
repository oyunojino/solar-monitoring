package dev.solarmonitoring.domain.mlpe;

import dev.solarmonitoring.domain.mlpe.MlpeDraft.Cell;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.StringPath;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.Zone;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** MLPE 구성 편집 저장 규칙 (EDIT-002). 격자 범위는 행 1~8, 열 1~12. */
public final class MlpeEditRules {

  public static final int ZONE_MAX_ROWS = 8;
  public static final int ZONE_MAX_COLS = 12;

  private MlpeEditRules() {}

  /** 구역명 오류. 없으면 빈 글자. exceptId는 이름을 바꾸는 구역 자신 */
  public static String zoneNameError(String name, List<Zone> zones, String exceptId) {
    String n = name == null ? "" : name.strip();
    if (n.isEmpty()) return "구역명을 입력하세요.";
    for (Zone z : zones) {
      if (!z.id().equals(exceptId) && n.equals(z.name())) return "이미 있는 구역명입니다.";
    }
    return "";
  }

  /** 저장 전 검사. 문제가 없으면 null */
  public static String checkDraft(MlpeDraft draft) {
    Set<String> ids = new HashSet<>();
    for (Zone z : draft.zones()) {
      if (z.id() == null || z.id().isEmpty() || !ids.add(z.id())) return "구역 ID가 올바르지 않습니다.";
      if (!zoneNameError(z.name(), draft.zones(), z.id()).isEmpty()) return "구역명이 비었거나 중복되었습니다.";
      if (z.rows() < 1 || z.rows() > ZONE_MAX_ROWS || z.cols() < 1 || z.cols() > ZONE_MAX_COLS)
        return "격자는 행 1~" + ZONE_MAX_ROWS + ", 열 1~" + ZONE_MAX_COLS + "입니다.";
    }
    Set<String> used = new HashSet<>();
    for (StringPath s : draft.strings()) {
      Zone zone =
          draft.zones().stream().filter(z -> z.id().equals(s.zoneId())).findFirst().orElse(null);
      if (zone == null) return "없는 구역의 스트링입니다.";
      for (Cell c : s.cells()) {
        boolean inGrid =
            c.row() >= 0 && c.col() >= 0 && c.row() < zone.rows() && c.col() < zone.cols();
        if (!inGrid) return "격자 밖 모듈이 있습니다.";
        if (!used.add(s.zoneId() + ":" + c.row() + "-" + c.col())) return "한 칸이 두 번 연결되었습니다.";
      }
    }
    return null;
  }

  /** 편집 결과를 구성으로. 빈 스트링은 빼고 스트링 번호를 1부터 다시 매긴다. 모듈 번호는 구역 순서 → 행 → 열 순으로 M01부터 다시 매긴다. */
  public static MlpeLayout layoutOf(MlpeDraft draft) {
    List<StringPath> strings = draft.strings().stream().filter(s -> !s.cells().isEmpty()).toList();
    Map<String, Integer> zoneIndex = new HashMap<>();
    for (int i = 0; i < draft.zones().size(); i++) zoneIndex.put(draft.zones().get(i).id(), i);

    record Placed(String zoneId, int row, int col, int stringNo, int order) {}
    List<Placed> placed = new ArrayList<>();
    for (int si = 0; si < strings.size(); si++) {
      StringPath s = strings.get(si);
      for (int ci = 0; ci < s.cells().size(); ci++) {
        Cell c = s.cells().get(ci);
        placed.add(new Placed(s.zoneId(), c.row(), c.col(), si + 1, ci + 1));
      }
    }
    placed.sort(
        Comparator.comparingInt((Placed p) -> zoneIndex.get(p.zoneId()))
            .thenComparingInt(Placed::row)
            .thenComparingInt(Placed::col));

    List<MlpeLayout.Module> modules = new ArrayList<>();
    for (int i = 0; i < placed.size(); i++) {
      Placed p = placed.get(i);
      modules.add(
          new MlpeLayout.Module(
              MlpeRules.moduleName(i + 1),
              i + 1,
              p.zoneId(),
              p.row(),
              p.col(),
              p.stringNo(),
              p.order()));
    }
    return new MlpeLayout(strings.size(), List.copyOf(draft.zones()), modules);
  }
}
