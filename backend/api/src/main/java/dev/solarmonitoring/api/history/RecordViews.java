package dev.solarmonitoring.api.history;

import java.time.Instant;
import java.util.List;
import tools.jackson.databind.JsonNode;

/** 알람·제어 이력(HIS-001)과 마이페이지(MY-002·003) 응답. 프론트 api/types.ts와 같은 모양이다. */
public final class RecordViews {

  private RecordViews() {}

  public record Page<T>(List<T> items, int page, int size, long total) {}

  public record AlarmAck(String by, Instant at, String memo) {}

  public record Alarm(
      String id,
      String plantId,
      String plantName,
      String type,
      String level,
      String inverterName,
      String message,
      String detail,
      Instant occurredAt,
      boolean acknowledged,
      AlarmAck ack,
      Instant resolvedAt) {}

  public record UnreadAlarmCount(long total, long critical, long warning, long info) {}

  public record Requester(String id, String name) {}

  /** setting은 저장한 ControlSetting JSON 그대로(없으면 null) */
  public record ControlRecord(
      String id,
      Instant requestedAt,
      Requester requester,
      String plantId,
      String plantName,
      String inverterId,
      String inverterName,
      String item,
      JsonNode setting,
      String result) {}

  public record Account(
      String loginId, String name, String role, String phone, String email, String businessName) {}

  public record BusinessDetail(
      String id,
      String name,
      String kind,
      String category,
      String registrationNo,
      String representative,
      String phone,
      String address,
      String email) {}

  public record MyProfile(Account account, BusinessDetail business) {}
}
