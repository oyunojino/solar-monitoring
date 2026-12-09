package dev.solarmonitoring.domain.control;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * 명령 결과 (Kafka 토픽 control-results, 키는 발전소 ID). 시뮬레이터가 보내고 API가 기록한다.
 *
 * @param status 제어·기동정지는 success 또는 failure. IV 스캔은 running(진행 시작), completed, failure
 * @param at 결과 시각
 * @param scan IV 스캔이 완료되면 곡선, 아니면 null
 */
public record ControlReply(
    long controlId, String plantId, String deviceId, String status, Instant at, IvScanData scan) {

  public static final String TOPIC = "control-results";
  public static final int PARTITIONS = 1;

  public static final Duration RETENTION = Duration.ofHours(1);

  public static final String SUCCESS = "success";
  public static final String FAILURE = "failure";
  public static final String RUNNING = "running";
  public static final String COMPLETED = "completed";

  /** 스캔 결과. 일사량은 스캔 시각의 경사면 일사량 */
  public record IvScanData(Instant scannedAt, double irradianceWm2, List<IvString> strings) {}

  /**
   * @param stringNo 인버터 안 번호(1부터)
   * @param plantStringNo 발전소 전체 번호
   */
  public record IvString(int stringNo, int plantStringNo, List<IvPoint> points) {}

  public record IvPoint(double v, double i) {}
}
