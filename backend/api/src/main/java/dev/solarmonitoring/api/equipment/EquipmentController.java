package dev.solarmonitoring.api.equipment;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.auth.UserAccounts.Account;
import dev.solarmonitoring.api.equipment.EquipmentRepository.Device;
import dev.solarmonitoring.api.equipment.EquipmentViews.EquipmentDevice;
import dev.solarmonitoring.api.equipment.EquipmentViews.EquipmentPoint;
import dev.solarmonitoring.api.equipment.EquipmentViews.PlantPoints;
import dev.solarmonitoring.api.equipment.EquipmentViews.PlantRef;
import dev.solarmonitoring.api.equipment.EquipmentViews.Rtu;
import dev.solarmonitoring.api.equipment.EquipmentViews.RtuLogPage;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.api.monitoring.MonitoringRepository;
import dev.solarmonitoring.domain.Coded;
import dev.solarmonitoring.domain.Kst;
import dev.solarmonitoring.domain.auth.Role;
import dev.solarmonitoring.domain.equipment.DeviceRules;
import dev.solarmonitoring.domain.equipment.PointKey;
import dev.solarmonitoring.domain.equipment.PointRules;
import dev.solarmonitoring.domain.equipment.PointRules.DeviceKind;
import dev.solarmonitoring.domain.equipment.PointRules.PointStatus;
import dev.solarmonitoring.domain.equipment.RtuRules;
import dev.solarmonitoring.domain.monitoring.CommStatus;
import dev.solarmonitoring.domain.monitoring.MonitoringRules;
import dev.solarmonitoring.domain.monitoring.Thresholds;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 설비 포인트(PNT-001), RTU 목록·통신 로그(RTU-001·002). 관리자·운영자만 쓴다. */
@RestController
public class EquipmentController {

  static final int PAGE_SIZE = 20;

  private final AccessScope scope;
  private final EquipmentRepository repo;
  private final MonitoringRepository monitoring;
  private final Clock clock;

  public EquipmentController(
      AccessScope scope, EquipmentRepository repo, MonitoringRepository monitoring, Clock clock) {
    this.scope = scope;
    this.repo = repo;
    this.monitoring = monitoring;
    this.clock = clock;
  }

  @GetMapping("/api/points")
  public PlantPoints points(
      @RequestParam(required = false) String plantId,
      @RequestParam(required = false) String deviceId,
      @RequestParam(required = false) String status,
      @RequestParam(required = false) String q) {
    Account account = staff();
    var plant =
        monitoring.plant(plantId == null ? "" : plantId).orElseThrow(ApiException::plantNotFound);
    scope.requirePlant(account, plant.id());
    Instant now = clock.instant();
    Instant from = now.minus(Duration.ofMinutes(Thresholds.COMM_WINDOW_MINUTES));

    List<Device> devices = repo.devices(plant.id());
    var inverterRows = repo.inverterRows(plant.id(), from, now);
    var sensorRows = repo.sensorRows(plant.id(), from, now);
    var lastReceived = repo.lastReceived(devices, now);

    List<EquipmentDevice> deviceViews = new ArrayList<>();
    List<EquipmentPoint> points = new ArrayList<>();
    for (Device d : devices) {
      boolean inverter = d.type().equals("inverter");
      DeviceKind kind = inverter ? DeviceKind.INVERTER : DeviceKind.IRRADIANCE_METER;
      String name = inverter ? DeviceRules.inverterName(d.seq()) : sensorName(d.seq());
      deviceViews.add(new EquipmentDevice(d.id(), name, kind.code()));

      Map<PointKey, Double> values = new EnumMap<>(PointKey.class);
      List<Instant> received;
      if (inverter) {
        var rows = inverterRows.getOrDefault(d.id(), List.of());
        received = rows.stream().map(EquipmentRepository.InverterRow::receivedAt).toList();
        if (!rows.isEmpty()) {
          var r = rows.getFirst();
          values.put(PointKey.ACTIVE_POWER, r.activeKw());
          values.put(PointKey.REACTIVE_POWER, r.reactiveKvar());
          values.put(PointKey.VOLTAGE_R, r.voltageR());
          values.put(PointKey.VOLTAGE_S, r.voltageS());
          values.put(PointKey.VOLTAGE_T, r.voltageT());
          values.put(PointKey.CURRENT_R, r.currentR());
          values.put(PointKey.CURRENT_S, r.currentS());
          values.put(PointKey.CURRENT_T, r.currentT());
          values.put(PointKey.TEMPERATURE, r.temperatureC());
          values.put(PointKey.DC_VOLTAGE, r.dcVoltageV());
          values.put(PointKey.DC_CURRENT, r.dcCurrentA());
        }
      } else {
        var rows = sensorRows.getOrDefault(d.id(), List.of());
        received = rows.stream().map(EquipmentRepository.SensorRow::receivedAt).toList();
        if (!rows.isEmpty()) values.put(PointKey.IRRADIANCE, rows.getFirst().irradianceWm2());
      }
      PointStatus pointStatus =
          MonitoringRules.commStatus(received, now) == CommStatus.NORMAL
              ? PointStatus.NORMAL
              : PointStatus.OLD;
      for (PointKey key : PointRules.pointsOf(kind)) {
        points.add(
            new EquipmentPoint(
                d.id(),
                name,
                key.code(),
                key.label(),
                key.unit(),
                pointStatus == PointStatus.OLD ? null : values.get(key),
                lastReceived.get(d.id()),
                pointStatus.code()));
      }
    }
    Instant updatedAt = lastReceived.values().stream().max(Instant::compareTo).orElse(null);
    PointStatus statusFilter = status == null ? null : Coded.fromCode(PointStatus.class, status);
    var filtered =
        points.stream()
            .filter(p ->
                PointRules.matches(
                    p.deviceId(),
                    p.name(),
                    Coded.fromCode(PointStatus.class, p.status()),
                    deviceId,
                    statusFilter,
                    q))
            .toList();
    return new PlantPoints(
        new PlantRef(plant.id(), plant.name()), updatedAt, deviceViews, filtered);
  }

  @GetMapping("/api/rtus")
  public List<Rtu> rtus(@RequestParam(required = false) String businessId) {
    Account account = staff();
    var ids = scope.visiblePlantIds(account, businessId);
    if (ids == null) throw ApiException.forbidden();
    Instant now = clock.instant();
    var rtus = repo.rtus(ids);
    var success =
        repo.successTimes(
            rtus.stream().map(EquipmentRepository.RtuRow::id).toList(),
            now.minus(Duration.ofMinutes(Thresholds.COMM_WINDOW_MINUTES)),
            now);
    var counts = repo.deviceCounts(ids);
    return rtus.stream()
        .map(r ->
            new Rtu(
                r.id(),
                r.name(),
                r.plantId(),
                r.plantName(),
                MonitoringRules.commStatus(success.getOrDefault(r.id(), List.of()), now).code(),
                repo.lastSuccess(r.id(), now),
                counts.getOrDefault(r.plantId(), 0)))
        .toList();
  }

  @GetMapping("/api/rtus/{rtuId}/logs")
  public RtuLogPage logs(
      @PathVariable String rtuId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to,
      @RequestParam(required = false) String result,
      @RequestParam(required = false) String page) {
    Account account = staff();
    var rtu =
        repo.rtu(rtuId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "RTU_NOT_FOUND", "RTU를 찾을 수 없습니다."));
    var visible = scope.visiblePlantIds(account, rtu.businessId());
    if (visible == null || !visible.contains(rtu.plantId())) throw ApiException.forbidden();

    Instant now = clock.instant();
    var range = RtuRules.clampLogRange(from, to, now);
    Instant start = LocalDate.parse(range.from()).atStartOfDay(Kst.ZONE).toInstant();
    Instant until = LocalDate.parse(range.to()).plusDays(1).atStartOfDay(Kst.ZONE).toInstant();
    var resultFilter = result == null ? null : Coded.fromCode(RtuRules.LogResult.class, result);
    String code = resultFilter == null ? null : resultFilter.code();
    int p = pageOf(page);
    long total = repo.logCount(rtuId, start, until, code);
    var items = repo.logs(rtuId, start, until, code, (p - 1) * PAGE_SIZE, PAGE_SIZE);
    return new RtuLogPage(items, p, PAGE_SIZE, total, range.from(), range.to());
  }

  /** 고객은 볼 수 없다. */
  private Account staff() {
    Account account = scope.current();
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    return account;
  }

  /** 1부터. 숫자가 아니거나 1보다 작으면 1 */
  static int pageOf(String page) {
    try {
      return Math.max(1, Integer.parseInt(page));
    } catch (NumberFormatException | NullPointerException e) {
      return 1;
    }
  }

  /** 일사량계 이름. 둘째부터 번호를 붙인다. */
  static String sensorName(int seq) {
    return seq <= 1 ? "일사량계" : "일사량계 " + seq;
  }
}
