package dev.solarmonitoring.api.control;

import dev.solarmonitoring.api.access.AccessScope;
import dev.solarmonitoring.api.control.ControlViews.PlantControl;
import dev.solarmonitoring.api.error.ApiException;
import dev.solarmonitoring.domain.auth.Role;
import java.time.Clock;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 발전소 제어 (CTL-003~007), IV 스캔·기동정지 (IVS-001~008). 관리자·운영자만 */
@RestController
public class ControlController {

  private final AccessScope scope;
  private final ControlScreenService screen;
  private final Clock clock;

  public ControlController(AccessScope scope, ControlScreenService screen, Clock clock) {
    this.scope = scope;
    this.screen = screen;
    this.clock = clock;
  }

  @GetMapping("/api/plants/{plantId}/control")
  public PlantControl control(@PathVariable String plantId) {
    var account = scope.current();
    if (account.role() == Role.CUSTOMER) throw ApiException.forbidden();
    scope.requirePlant(account, plantId);
    return screen.screen(plantId, clock.instant());
  }
}
