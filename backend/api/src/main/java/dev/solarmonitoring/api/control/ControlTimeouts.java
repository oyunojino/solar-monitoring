package dev.solarmonitoring.api.control;

import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.control.IvScanRules;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 시간초과: 제어·기동정지는 30초 뒤 timeout, IV 스캔은 3분 뒤 failure. 몇 초마다 확인한다(서버가 여러 대여도 조건부로 바꿔 한 번만). */
@Component
public class ControlTimeouts {

  private static final Logger log = LoggerFactory.getLogger(ControlTimeouts.class);

  private final ControlRepository repo;
  private final Clock clock;

  public ControlTimeouts(ControlRepository repo, Clock clock) {
    this.repo = repo;
    this.clock = clock;
  }

  @Scheduled(fixedDelay = 2000, initialDelay = 2000)
  void scheduled() {
    try {
      expire();
    } catch (RuntimeException e) {
      log.warn("시간초과 확인 실패: {}", e.getMessage());
    }
  }

  public int expire() {
    Instant now = clock.instant();
    int n =
        repo.expire(
            now.minus(ControlRules.TIMEOUT),
            now.minus(IvScanRules.LIMIT),
            ControlRules.TIMEOUT,
            IvScanRules.LIMIT);
    if (n > 0) log.info("시간초과 처리 {}건", n);
    return n;
  }
}
