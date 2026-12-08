package dev.solarmonitoring.domain.equipment;

import static dev.solarmonitoring.domain.equipment.RtuRules.*;
import static org.assertj.core.api.Assertions.assertThat;

import dev.solarmonitoring.domain.KstTimes;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** 프론트 domain/equipment/rtu.test.ts와 같은 사례(표시 형식 제외) */
class RtuRulesTest {

  static final Instant NOW = KstTimes.kst(2026, 12, 3, 12, 0, 0);

  @Test
  void 보관_첫날은_오늘_포함_90일_전() {
    assertThat(oldestLogDay(NOW)).isEqualTo("2026-09-05");
  }

  @Test
  void 기본은_오늘_하루() {
    assertThat(clampLogRange(null, null, NOW)).isEqualTo(new DayRange("2026-12-03", "2026-12-03"));
    assertThat(clampLogRange("abc", "2026-13-01", NOW))
        .isEqualTo(new DayRange("2026-12-03", "2026-12-03"));
  }

  @Test
  void 보관_기간_밖_미래_순서_뒤집힘을_맞춘다() {
    assertThat(clampLogRange("2026-01-01", "2026-12-01", NOW))
        .isEqualTo(new DayRange("2026-09-05", "2026-12-01"));
    assertThat(clampLogRange("2026-12-01", "2026-12-31", NOW))
        .isEqualTo(new DayRange("2026-12-01", "2026-12-03"));
    assertThat(clampLogRange("2026-12-02", "2026-11-30", NOW))
        .isEqualTo(new DayRange("2026-11-30", "2026-11-30"));
    assertThat(clampLogRange("2026-01-01", "2026-02-01", NOW))
        .isEqualTo(new DayRange("2026-12-03", "2026-12-03"));
  }

  @Test
  void 이름() {
    assertThat(rtuName(1)).isEqualTo("RTU-001");
  }
}
