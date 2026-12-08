package dev.solarmonitoring.domain.equipment;

import dev.solarmonitoring.domain.Coded;
import java.util.List;
import java.util.Locale;

/** 설비 포인트 (PNT-001). 설비 종류별 포인트와 검색 조건 */
public final class PointRules {

  /** 포인트 화면의 설비 종류 */
  public enum DeviceKind implements Coded {
    INVERTER,
    IRRADIANCE_METER;

    @Override
    public String code() {
      return Coded.lower(this);
    }
  }

  /** 포인트 상태: 통신 기준(정상 / OLD) */
  public enum PointStatus implements Coded {
    NORMAL,
    OLD;

    @Override
    public String code() {
      return Coded.lower(this);
    }
  }

  public static final List<PointKey> INVERTER_POINTS =
      List.of(
          PointKey.ACTIVE_POWER,
          PointKey.REACTIVE_POWER,
          PointKey.VOLTAGE_R,
          PointKey.VOLTAGE_S,
          PointKey.VOLTAGE_T,
          PointKey.CURRENT_R,
          PointKey.CURRENT_S,
          PointKey.CURRENT_T,
          PointKey.TEMPERATURE,
          PointKey.DC_VOLTAGE,
          PointKey.DC_CURRENT);

  public static final List<PointKey> IRRADIANCE_POINTS = List.of(PointKey.IRRADIANCE);

  private PointRules() {}

  public static List<PointKey> pointsOf(DeviceKind kind) {
    return kind == DeviceKind.INVERTER ? INVERTER_POINTS : IRRADIANCE_POINTS;
  }

  /** 검색 필터. deviceId·status가 null이거나 비면 전체, q는 포인트명 부분 일치(앞뒤 공백 무시, 영문 대소문자 무시) */
  public static boolean matches(
      String pointDeviceId,
      String pointName,
      PointStatus pointStatus,
      String deviceId,
      PointStatus status,
      String q) {
    String query = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
    return (deviceId == null || deviceId.isEmpty() || pointDeviceId.equals(deviceId))
        && (status == null || pointStatus == status)
        && (query.isEmpty() || pointName.toLowerCase(Locale.ROOT).contains(query));
  }
}
