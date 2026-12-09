package dev.solarmonitoring.domain.control;

import java.time.Duration;
import java.time.Instant;

/**
 * 제어·기동정지·IV 스캔 명령 (Kafka 토픽 control-commands, 키는 발전소 ID). API가 보내고 시뮬레이터가 받는다.
 *
 * @param item ControlItem 코드(active_power, iv_scan 등)
 * @param setting 제어 설정값. 기동·정지와 IV 스캔은 null
 */
public record ControlCommand(
    long controlId,
    String plantId,
    String deviceId,
    String item,
    ControlSetting.Flat setting,
    Instant requestedAt) {

  public static final String TOPIC = "control-commands";

  /** 결과를 기다리는 시간(3분)보다 오래 둘 필요가 없다. */
  public static final int PARTITIONS = 1;

  public static final Duration RETENTION = Duration.ofHours(1);
}
