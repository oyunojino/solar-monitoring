package dev.solarmonitoring.domain.mlpe;

import java.util.List;

/** MLPE 구성 편집 결과 (EDIT-002). 프론트 MlpeDraft와 같은 모양이다. */
public record MlpeDraft(List<Zone> zones, List<StringPath> strings) {

  /** 구역: 행·열 격자 */
  public record Zone(String id, String name, int rows, int cols) {}

  /** 칸 위치(0부터) */
  public record Cell(int row, int col) {}

  /** 스트링 하나: 한 구역 안에서 연결 순서대로 */
  public record StringPath(String zoneId, List<Cell> cells) {}
}
