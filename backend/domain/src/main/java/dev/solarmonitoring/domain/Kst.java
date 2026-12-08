package dev.solarmonitoring.domain;

import java.time.ZoneId;

/** 일·월·시간대 경계에 쓰는 한국 시간 */
public final class Kst {

  public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

  private Kst() {}
}
