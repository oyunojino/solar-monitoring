package dev.solarmonitoring.api.plant;

import dev.solarmonitoring.api.plant.PlantProfileViews.PlantProfile;
import dev.solarmonitoring.api.plant.PlantProfileViews.PlantProfileList;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 발전소 정보 (PLNT-001 ~ 003) */
@RestController
public class PlantProfileController {

  private final PlantProfileService service;

  public PlantProfileController(PlantProfileService service) {
    this.service = service;
  }

  @GetMapping("/api/plant-profiles")
  public PlantProfileList list(
      @RequestParam(required = false) String businessId,
      @RequestParam(required = false) String q,
      @RequestParam(required = false) String province) {
    return service.list(businessId, q, province);
  }

  @GetMapping("/api/plant-profiles/{plantId}")
  public PlantProfile get(@PathVariable String plantId) {
    return service.get(plantId);
  }

  @PostMapping("/api/plant-profiles")
  @ResponseStatus(HttpStatus.CREATED)
  public PlantProfile create(
      @RequestParam(required = false) String businessId,
      @RequestBody(required = false) JsonNode body) {
    return service.create(businessId, body);
  }

  @PutMapping("/api/plant-profiles/{plantId}")
  public PlantProfile update(
      @PathVariable String plantId, @RequestBody(required = false) JsonNode body) {
    return service.update(plantId, body);
  }
}
