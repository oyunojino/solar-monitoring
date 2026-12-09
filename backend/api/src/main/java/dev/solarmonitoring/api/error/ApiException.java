package dev.solarmonitoring.api.error;

import org.springframework.http.HttpStatus;

/** {code, message} 오류 응답이 되는 예외 */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final String code;

  public ApiException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public HttpStatus status() {
    return status;
  }

  public String code() {
    return code;
  }

  public static ApiException unauthorized() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "로그인이 필요합니다.");
  }

  public static ApiException plantNotFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "PLANT_NOT_FOUND", "발전소를 찾을 수 없습니다.");
  }

  /** 조회 기간 오류 (PMON-001, MLPE-001) */
  public static ApiException period(dev.solarmonitoring.domain.period.PeriodCheck check) {
    return switch (check) {
      case BEFORE_INSTALL ->
          new ApiException(HttpStatus.BAD_REQUEST, "BEFORE_INSTALL", "설치일 이전 기간은 조회할 수 없습니다.");
      case FUTURE ->
          new ApiException(HttpStatus.BAD_REQUEST, "FUTURE_PERIOD", "아직 오지 않은 기간은 조회할 수 없습니다.");
      default -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PERIOD", "조회 조건이 올바르지 않습니다.");
    };
  }

  /** 입력 오류(400 INVALID_INPUT): 첫 오류 문구 */
  public static ApiException invalid(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
  }

  /** 항목별 오류 중 첫 문구로 */
  public static ApiException invalid(java.util.Map<String, String> errors) {
    return invalid(errors.values().stream().findFirst().orElse("입력이 올바르지 않습니다."));
  }

  public static ApiException forbidden() {
    return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "권한이 없습니다.");
  }
}
