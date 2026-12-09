package dev.solarmonitoring.api.monitoring;

import dev.solarmonitoring.api.monitoring.MonitoringData.PlantInput;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.monitoring.Thresholds;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;

/** 발전소 실시간 현황 계산. 실시간 모니터링, 대시보드, 제어 화면이 함께 쓴다. */
@Service
public class RealtimeService {

  private final MonitoringRepository repo;

  public RealtimeService(MonitoringRepository repo) {
    this.repo = repo;
  }

  /** 발전소 이름순 계산 결과 */
  public List<RealtimeCalculator.Result> calculate(List<String> ids, Instant now) {
    Instant todayStart = now.atZone(Kst.ZONE).toLocalDate().atStartOfDay(Kst.ZONE).toInstant();
    // 자정 직후에도 통신 판정이 끊기지 않도록 최근 15분은 전날 것도 읽는다.
    Instant commFrom = now.minus(Duration.ofMinutes(Thresholds.COMM_WINDOW_MINUTES));
    Instant from = commFrom.isBefore(todayStart) ? commFrom : todayStart;
    var plants = repo.plants(ids);
    var inverters = repo.inverters(ids);
    var readings = repo.readings(ids, from);
    var irradiance = repo.latestIrradiance(ids, from, now);
    var weather = repo.latestWeather(ids, todayStart.minus(Duration.ofDays(1)), now);
    var alarms = repo.activeAlarms(ids);
    return plants.stream()
        .map(p ->
            RealtimeCalculator.calculate(
                new PlantInput(
                    p,
                    inverters.getOrDefault(p.id(), List.of()),
                    readings.getOrDefault(p.id(), List.of()),
                    irradiance.get(p.id()),
                    weather.get(p.id()),
                    alarms.getOrDefault(p.id(), List.of())),
                now))
        .toList();
  }
}
