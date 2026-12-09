package dev.solarmonitoring.api.simulator;

import dev.solarmonitoring.api.simulator.SimulatorViews.SimInjectionRecord;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimPlant;
import dev.solarmonitoring.api.simulator.SimulatorViews.SimulatorStatus;
import java.util.List;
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

/** 시뮬레이터 (SIM-001 ~ 003) */
@RestController
public class SimulatorAdminController {

  private final SimulatorAdminService service;

  public SimulatorAdminController(SimulatorAdminService service) {
    this.service = service;
  }

  @GetMapping("/api/simulator")
  public SimulatorStatus status(@RequestParam(required = false) String businessId) {
    return service.status(businessId);
  }

  @PutMapping("/api/simulator/plants/{plantId}/settings")
  public SimPlant settings(
      @PathVariable String plantId, @RequestBody(required = false) JsonNode body) {
    return service.setWeather(plantId, body);
  }

  @PostMapping("/api/simulator/plants/{plantId}/start")
  public SimPlant start(@PathVariable String plantId) {
    return service.setRunning(plantId, true);
  }

  @PostMapping("/api/simulator/plants/{plantId}/stop")
  public SimPlant stop(@PathVariable String plantId) {
    return service.setRunning(plantId, false);
  }

  @GetMapping("/api/simulator/injections")
  public List<SimInjectionRecord> injections(@RequestParam(required = false) String businessId) {
    return service.injections(businessId);
  }

  @PostMapping("/api/simulator/injections")
  @ResponseStatus(HttpStatus.CREATED)
  public SimInjectionRecord inject(@RequestBody(required = false) JsonNode body) {
    return service.inject(body);
  }
}
