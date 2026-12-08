package dev.solarmonitoring.domain.mlpe;

import java.util.List;

/** 저장할 MLPE 구성: 구역과 번호를 다시 매긴 모듈 */
public record MlpeLayout(int stringCount, List<MlpeDraft.Zone> zones, List<Module> modules) {

  /** 모듈. order는 스트링 안 연결 순서(1부터) */
  public record Module(
      String id, int no, String zoneId, int row, int col, int stringNo, int order) {}
}
