package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.control.ControlRepository.InverterRow;
import dev.solarmonitoring.api.control.ControlRepository.OperationRow;
import dev.solarmonitoring.api.control.ControlViews.ControlRequest;
import dev.solarmonitoring.api.control.ControlViews.InverterControlStatus;
import dev.solarmonitoring.api.control.ControlViews.IvScan;
import dev.solarmonitoring.api.control.ControlViews.OperationPoint;
import dev.solarmonitoring.api.monitoring.MonitoringViews.InverterRealtime;
import dev.solarmonitoring.domain.control.ControlRules;
import dev.solarmonitoring.domain.monitoring.CommStatus;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/**
 * 제어 화면의 인버터 운전 현황 (CTL-004·005·007, IVS-002·003). 가짜 API(mocks/data/plants.ts의 plantControl)와 같은
 * 방식이다.
 *
 * <ul>
 *   <li>통신 상태와 마지막 수신 시각은 실시간 모니터링과 같다. 통신 비정상이면 계측값은 null, 추이는 빈 배열
 *   <li>역률 = P / √(P² + Q²), 유효전력이 0이면 null
 *   <li>최근 1시간 추이: 마지막 구간부터 60분 전까지(5분 13점). 시각은 구간 끝
 * </ul>
 */
public final class ControlScreenCalculator {

  static final Duration INTERVAL = Duration.ofMinutes(5);
  static final Duration TREND = Duration.ofHours(1);

  private ControlScreenCalculator() {}

  public static InverterControlStatus inverter(
      InverterRow inv,
      InverterRealtime realtime,
      List<OperationRow> rows,
      boolean stopped,
      ControlRequest pending,
      IvScan pendingScan) {
    boolean normal = CommStatus.NORMAL.code().equals(realtime.commStatus());
    OperationRow latest = rows.stream().max(Comparator.comparing(OperationRow::time)).orElse(null);
    boolean live = normal && latest != null;
    List<OperationPoint> trend =
        live
            ? rows.stream()
                .filter(r -> !r.time().isBefore(latest.time().minus(TREND)))
                .sorted(Comparator.comparing(OperationRow::time))
                .map(ControlScreenCalculator::point)
                .toList()
            : List.of();
    return new InverterControlStatus(
        inv.id(),
        inv.name(),
        realtime.commStatus(),
        inv.ratedKw(),
        live ? latest.activeKw() : null,
        live ? latest.reactiveKvar() : null,
        live ? ControlRules.powerFactor(latest.activeKw(), latest.reactiveKvar()) : null,
        realtime.lastReceivedAt(),
        live ? latest.dcCurrentA() : null,
        stopped,
        pending,
        pendingScan,
        trend);
  }

  static OperationPoint point(OperationRow r) {
    Instant at = r.time().plus(INTERVAL);
    return new OperationPoint(
        at,
        r.activeKw(),
        r.reactiveKvar(),
        ControlRules.powerFactor(r.activeKw(), r.reactiveKvar()));
  }
}
