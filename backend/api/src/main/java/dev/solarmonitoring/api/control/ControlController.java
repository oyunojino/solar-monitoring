package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.control.ControlViews.ControlRequest;
import dev.solarmonitoring.api.control.ControlViews.ControlRequestBody;
import dev.solarmonitoring.api.control.ControlViews.InverterStrings;
import dev.solarmonitoring.api.control.ControlViews.IvScan;
import dev.solarmonitoring.api.control.ControlViews.IvScanRequestBody;
import dev.solarmonitoring.api.control.ControlViews.PlantControl;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.auth.Role;
import java.time.Clock;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 발전소 제어 (CTL-003~007), IV 스캔·기동정지 (IVS-001~008). 관리자·운영자만 */
@RestController
public class ControlController {

  private final AccessScope scope;
  private final ControlScreenService screen;
  private final ControlService service;
  private final Clock clock;

  public ControlController(
      AccessScope scope, ControlScreenService screen, ControlService service, Clock clock) {
    this.scope = scope;
    this.screen = screen;
    this.service = service;
    this.clock = clock;
  }

  @GetMapping("/api/plants/{plantId}/control")
  public PlantControl control(@PathVariable String plantId) {
    var account = scope.current();
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    scope.requirePlant(account, plantId);
    return screen.screen(plantId, clock.instant());
  }

  /** 제어·기동정지 요청 (CTL-006, IVS-005). 결과는 진행 조회로 확인한다. */
  @PostMapping("/api/controls")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public ControlRequest request(@RequestBody ControlRequestBody body) {
    return service.requestControl(scope.current(), body);
  }

  @GetMapping("/api/controls/{controlId}")
  public ControlRequest controlStatus(@PathVariable String controlId) {
    return service.control(scope.current(), controlId);
  }

  /** IV 스캔 요청 (IVS-006) */
  @PostMapping("/api/iv-scans")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public IvScan scan(@RequestBody IvScanRequestBody body) {
    return service.requestScan(scope.current(), body.inverterId());
  }

  @GetMapping("/api/iv-scans/{scanId}")
  public IvScan scanStatus(@PathVariable String scanId) {
    return service.scan(scope.current(), scanId);
  }

  /** 스트링 정보와 마지막 스캔 IV 포인트 (IVS-007·008) */
  @GetMapping("/api/inverters/{inverterId}/strings")
  public InverterStrings strings(@PathVariable String inverterId) {
    return service.strings(scope.current(), inverterId);
  }
}
