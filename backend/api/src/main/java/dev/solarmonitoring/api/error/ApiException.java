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

  public static ApiException forbidden() {
    return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "권한이 없습니다.");
  }
}
