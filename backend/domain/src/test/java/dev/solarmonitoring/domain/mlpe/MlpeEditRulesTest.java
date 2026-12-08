package dev.solarmonitoring.domain.mlpe;

import static dev.solarmonitoring.domain.mlpe.MlpeEditRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.mlpe.MlpeDraft.Cell;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.StringPath;
import dev.solarmonitoring.domain.mlpe.MlpeDraft.Zone;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 프론트 domain/mlpe/edit.test.ts의 저장 사례(화면 조작 사례 제외) */
class MlpeEditRulesTest {

  static Cell c(int row, int col) {
    return new Cell(row, col);
  }

  static final Zone ZONE_A = new Zone("z1", "A구역", 2, 4);
  static final Zone ZONE_B = new Zone("z2", "B구역", 1, 3);
  static final MlpeDraft DRAFT =
      new MlpeDraft(
          List.of(ZONE_A, ZONE_B),
          List.of(
              new StringPath("z1", List.of(c(0, 0), c(0, 1), c(0, 2), c(0, 3), c(1, 3), c(1, 2))),
              new StringPath("z2", List.of(c(0, 2), c(0, 1)))));

  static MlpeDraft withString(List<Cell> cells, String zoneId) {
    var strings = new ArrayList<>(DRAFT.strings());
    strings.add(new StringPath(zoneId, cells));
    return new MlpeDraft(DRAFT.zones(), strings);
  }

  @Test
  void 모듈_번호는_구역_행_열_순_스트링_안_순서는_연결_순서() {
    var strings = new ArrayList<StringPath>();
    strings.add(new StringPath("z1", List.of()));
    strings.addAll(DRAFT.strings());
    var layout = layoutOf(new MlpeDraft(DRAFT.zones(), strings));

    assertThat(layout.stringCount()).isEqualTo(2);
    assertThat(layout.modules())
        .extracting(m ->
            "%s:%s(%d,%d)S%d#%d"
                .formatted(m.id(), m.zoneId(), m.row(), m.col(), m.stringNo(), m.order()))
        .containsExactly(
            "M01:z1(0,0)S1#1",
            "M02:z1(0,1)S1#2",
            "M03:z1(0,2)S1#3",
            "M04:z1(0,3)S1#4",
            "M05:z1(1,2)S1#6",
            "M06:z1(1,3)S1#5",
            "M07:z2(0,1)S2#2",
            "M08:z2(0,2)S2#1");
  }

  @Test
  void 서버_검사_격자_밖_중복_칸_없는_구역_크기_이름() {
    assertThat(checkDraft(DRAFT)).isNull();
    assertThat(checkDraft(withString(List.of(c(0, 3)), "z2"))).isEqualTo("격자 밖 모듈이 있습니다.");
    assertThat(checkDraft(withString(List.of(c(0, 0), c(0, 0)), "z2")))
        .isEqualTo("한 칸이 두 번 연결되었습니다.");
    assertThat(checkDraft(withString(List.of(c(0, 1)), "z2"))).isEqualTo("한 칸이 두 번 연결되었습니다.");
    assertThat(checkDraft(withString(List.of(c(0, 0)), "z9"))).isEqualTo("없는 구역의 스트링입니다.");
    assertThat(
            checkDraft(
                new MlpeDraft(List.of(new Zone("z1", "A구역", 9, 4), ZONE_B), DRAFT.strings())))
        .isEqualTo("격자는 행 1~8, 열 1~12입니다.");
    assertThat(
            checkDraft(
                new MlpeDraft(List.of(ZONE_A, new Zone("z2", "A구역", 1, 3)), DRAFT.strings())))
        .isEqualTo("구역명이 비었거나 중복되었습니다.");
  }

  @Test
  void 구역명_오류() {
    assertThat(zoneNameError(" ", DRAFT.zones(), "z1")).isEqualTo("구역명을 입력하세요.");
    assertThat(zoneNameError("B구역", DRAFT.zones(), "z1")).isEqualTo("이미 있는 구역명입니다.");
    assertThat(zoneNameError("A구역", DRAFT.zones(), "z1")).isEmpty();
  }
}
