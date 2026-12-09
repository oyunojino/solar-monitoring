package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.control.ControlRepository.ScanString;
import dev.solarmonitoring.domain.control.ControlReply;
import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.control.IvScanRules;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * 시뮬레이터가 보낸 명령 결과(control-results)를 기록한다. API 서버들이 한 그룹으로 나눠 읽는다. 처리 중이고 기한 안의 요청에만 기록하므로 늦게 온
 * 결과(이미 시간초과)나 같은 결과를 두 번 받아도 바뀌지 않는다.
 */
@Component
public class ControlResultListener {

  private static final Logger log = LoggerFactory.getLogger(ControlResultListener.class);

  private final ControlRepository repo;
  private final TransactionTemplate tx;
  private final JsonMapper json;
  private final Clock clock;

  public ControlResultListener(
      ControlRepository repo, TransactionTemplate tx, JsonMapper json, Clock clock) {
    this.repo = repo;
    this.tx = tx;
    this.json = json;
    this.clock = clock;
  }

  @KafkaListener(
      id = "control-results",
      topics = ControlReply.TOPIC,
      groupId = "api-control-results")
  public void onMessage(String value) {
    ControlReply r;
    try {
      r = json.readValue(value, ControlReply.class);
    } catch (JacksonException e) {
      log.warn("읽을 수 없는 명령 결과를 건너뜀: {}", e.getOriginalMessage());
      return;
    }
    apply(r);
  }

  void apply(ControlReply r) {
    var row = repo.request(r.controlId()).orElse(null);
    if (row == null) return;
    Instant now = clock.instant();
    Instant at = r.at() != null ? r.at() : now;
    if (!row.scan()) {
      if (ControlReply.SUCCESS.equals(r.status()) || ControlReply.FAILURE.equals(r.status())) {
        repo.finishControl(row.id(), r.status(), at, now.minus(ControlRules.TIMEOUT));
      }
      return;
    }
    Instant notBefore = now.minus(IvScanRules.LIMIT);
    switch (r.status()) {
      case ControlReply.RUNNING -> repo.scanRunning(row.id(), notBefore);
      case ControlReply.FAILURE -> repo.finishScan(row.id(), ControlReply.FAILURE, at, notBefore);
      case ControlReply.COMPLETED -> {
        if (r.scan() == null) {
          repo.finishScan(row.id(), ControlReply.FAILURE, at, notBefore);
          return;
        }
        tx.executeWithoutResult(s -> {
          if (!repo.finishScan(row.id(), ControlReply.COMPLETED, at, notBefore)) return;
          repo.saveScan(
              row.id(),
              r.scan().scannedAt(),
              r.scan().irradianceWm2(),
              r.scan().strings().stream()
                  .map(x ->
                      new ScanString(
                          x.stringNo(), x.plantStringNo(), json.writeValueAsString(x.points())))
                  .toList());
        });
      }
      default -> log.warn("모르는 결과 상태를 건너뜀: {} {}", r.controlId(), r.status());
    }
  }
}
