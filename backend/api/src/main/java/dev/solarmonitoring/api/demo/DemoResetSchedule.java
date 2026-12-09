package dev.solarmonitoring.api.demo;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 공개 데모에서 매일 04:00(한국 시간)에 기준 정보를 시드로 되돌린다. DEMO_RESET_ENABLED=true일 때만 */
@Component
@ConditionalOnProperty(name = "demo.reset.enabled", havingValue = "true")
public class DemoResetSchedule {

  private final DemoReset reset;

  public DemoResetSchedule(DemoReset reset) {
    this.reset = reset;
  }

  @Scheduled(cron = "${demo.reset.cron:0 0 4 * * *}", zone = "Asia/Seoul")
  public void run() {
    reset.reset();
  }
}
