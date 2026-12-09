package dev.solarmonitoring.api.mlpe;

import dev.solarmonitoring.api.mlpe.MlpeViews.Layout;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** MLPE 구성 편집 (EDIT-002) */
@RestController
public class MlpeConfigController {

  private final MlpeConfigService service;

  public MlpeConfigController(MlpeConfigService service) {
    this.service = service;
  }

  @GetMapping("/api/mlpe/plants/{plantId}/config")
  public Layout config(@PathVariable String plantId) {
    return service.config(plantId);
  }

  @PutMapping("/api/mlpe/plants/{plantId}/config")
  public Layout save(@PathVariable String plantId, @RequestBody(required = false) JsonNode body) {
    return service.save(plantId, body);
  }
}
