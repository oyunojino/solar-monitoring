package dev.solarmonitoring.api.device;

import dev.solarmonitoring.api.device.DeviceRepository.Device;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 설비 (DEV-001 ~ 003) */
@RestController
public class DeviceController {

  private final DeviceService service;

  public DeviceController(DeviceService service) {
    this.service = service;
  }

  @GetMapping("/api/devices")
  public List<Device> list(
      @RequestParam(required = false) String plantId,
      @RequestParam(required = false) String type,
      @RequestParam(required = false) String link) {
    return service.list(plantId == null ? "" : plantId, type, link);
  }

  @PostMapping("/api/devices")
  @ResponseStatus(HttpStatus.CREATED)
  public Device create(@RequestBody(required = false) JsonNode body) {
    return service.create(body);
  }

  @PostMapping("/api/devices/{deviceId}/link")
  public Device link(@PathVariable String deviceId, @RequestBody(required = false) JsonNode body) {
    return service.link(deviceId, body);
  }

  @PostMapping("/api/devices/{deviceId}/unlink")
  public Device unlink(@PathVariable String deviceId) {
    return service.unlink(deviceId);
  }
}
