package dev.solarmonitoring.simulator.command;

import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.control.ControlCommand;
import dev.solarmonitoring.domain.control.ControlItem;
import dev.solarmonitoring.domain.control.ControlReply;
import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.control.ControlSetting;
import dev.solarmonitoring.domain.control.IvScanRules;
import dev.solarmonitoring.simulator.config.SimulatorProperties;
import dev.solarmonitoring.simulator.engine.SimulatorEngine;
import dev.solarmonitoring.simulator.engine.SimulatorEngine.Answer;
import dev.solarmonitoring.simulator.model.ControlEffects;
import dev.solarmonitoring.simulator.model.IvCurve;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * 제어·기동정지·IV 스캔 명령(control-commands)에 답한다(control-results). 결과는 상황에 따른다.
 *
 * <ul>
 *   <li>평소: 제어·기동정지는 1~3초 뒤 성공. 성공한 설정은 그 시각 이후 구간의 계측에 반영한다.
 *   <li>그 인버터에 장애를 주입했으면 실패
 *   <li>발전소 시뮬레이터 정지, RTU·인버터 지연 주입, 통신 두절이면 답하지 않는다(API가 시간초과로 처리)
 *   <li>IV 스캔: 2초 뒤 진행, 20초 뒤 곡선과 함께 완료. 끝날 때 다시 확인해 장애나 정지면 실패, 응답할 수 없으면 답하지 않는다.
 * </ul>
 */
@Component
public class CommandHandler {

  private static final Logger log = LoggerFactory.getLogger(CommandHandler.class);

  private final SimulatorEngine engine;
  private final SimulatorProperties.Control timing;
  private final KafkaTemplate<String, Object> kafka;
  private final TaskScheduler scheduler;
  private final JsonMapper json;
  private final Clock clock;

  public CommandHandler(
      SimulatorEngine engine,
      SimulatorProperties props,
      KafkaTemplate<String, Object> kafka,
      TaskScheduler scheduler,
      JsonMapper json,
      Clock clock) {
    this.engine = engine;
    this.timing = props.control();
    this.kafka = kafka;
    this.scheduler = scheduler;
    this.json = json;
    this.clock = clock;
  }

  @KafkaListener(id = "control-commands", topics = ControlCommand.TOPIC, groupId = "simulator")
  public void onMessage(String value) {
    ControlCommand c;
    try {
      c = json.readValue(value, ControlCommand.class);
    } catch (JacksonException e) {
      log.warn("읽을 수 없는 명령을 건너뜀: {}", e.getOriginalMessage());
      return;
    }
    handle(c);
  }

  /** 명령 하나를 처리한다. 결과는 나중에 보낸다. */
  public void handle(ControlCommand c) {
    ControlItem item = Coded.fromCode(ControlItem.class, c.item());
    if (item == null) {
      log.warn("모르는 제어 항목을 건너뜀: {}", c.item());
      return;
    }
    Instant now = clock.instant();
    // 시뮬레이터가 쉬는 동안 쌓인 명령은 API가 이미 시간초과로 처리했다.
    Duration limit = item == ControlItem.IV_SCAN ? IvScanRules.LIMIT : ControlRules.TIMEOUT;
    if (c.requestedAt() != null && c.requestedAt().plus(limit).isBefore(now)) {
      log.info("오래된 명령을 건너뜀: {} {}", c.controlId(), c.requestedAt());
      return;
    }
    Answer answer = engine.answer(c.plantId(), c.deviceId(), now);
    log.info("명령 {} {} {} → {}", c.controlId(), c.deviceId(), c.item(), answer);
    if (answer == Answer.SILENT) return;
    if (item == ControlItem.IV_SCAN) {
      scan(c, answer);
      return;
    }
    later(
        replyDelay(),
        () -> {
          Instant at = clock.instant();
          if (answer == Answer.OK) {
            ControlSetting setting = ControlSetting.of(c.setting());
            engine.applyEffect(c.deviceId(), new ControlEffects.Effect(at, item, setting));
          }
          reply(c, answer == Answer.OK ? ControlReply.SUCCESS : ControlReply.FAILURE, at, null);
        });
  }

  private void scan(ControlCommand c, Answer answer) {
    if (answer == Answer.FAIL) {
      later(timing.scanStart(), () -> reply(c, ControlReply.FAILURE, clock.instant(), null));
      return;
    }
    later(timing.scanStart(), () -> reply(c, ControlReply.RUNNING, clock.instant(), null));
    later(
        timing.scanStart().plus(timing.scanRun()),
        () -> {
          Instant at = clock.instant();
          Answer end = engine.answer(c.plantId(), c.deviceId(), at);
          if (end == Answer.SILENT) return;
          var inv = engine.inverter(c.plantId(), c.deviceId());
          Double irr = engine.irradianceAt(c.plantId(), at);
          if (end == Answer.FAIL
              || inv == null
              || irr == null
              || engine.stoppedAt(c.deviceId(), at)) {
            reply(c, ControlReply.FAILURE, at, null);
            return;
          }
          var data = new ControlReply.IvScanData(at, irr, IvCurve.strings(inv, irr));
          reply(c, ControlReply.COMPLETED, at, data);
        });
  }

  private Duration replyDelay() {
    long min = timing.replyMin().toMillis();
    long max = Math.max(min, timing.replyMax().toMillis());
    return Duration.ofMillis(min + ThreadLocalRandom.current().nextLong(max - min + 1));
  }

  private void later(Duration delay, Runnable task) {
    scheduler.schedule(
        () -> {
          try {
            task.run();
          } catch (RuntimeException e) {
            log.warn("명령 처리 실패: {}", e.getMessage());
          }
        },
        // 기다리는 시간은 스케줄러 시계로 잰다(결과 시각은 시뮬레이터 시계).
        scheduler.getClock().instant().plus(delay));
  }

  private void reply(ControlCommand c, String status, Instant at, ControlReply.IvScanData scan) {
    var r = new ControlReply(c.controlId(), c.plantId(), c.deviceId(), status, at, scan);
    kafka
        .send(ControlReply.TOPIC, c.plantId(), r)
        .whenComplete((res, e) -> {
          if (e != null) log.warn("결과 전송 실패 {}: {}", c.controlId(), e.getMessage());
        });
  }
}
