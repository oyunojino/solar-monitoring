package dev.solarmonitoring.api.error;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {

  @ExceptionHandler(ApiException.class)
  ResponseEntity<ApiError> handle(ApiException e) {
    var builder = ResponseEntity.status(e.status());
    if (e instanceof RetryAfterException r) {
      builder.header("Retry-After", String.valueOf(r.retryAfterSeconds()));
    }
    return builder.body(new ApiError(e.code(), e.getMessage()));
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<ApiError> unreadable() {
    return ResponseEntity.status(HttpStatus.BAD_REQUEST)
        .body(new ApiError("INVALID_REQUEST", "요청 형식이 올바르지 않습니다."));
  }

  /** 잠시 뒤 다시 시도하라는 오류(429) */
  public static class RetryAfterException extends ApiException {
    private final long retryAfterSeconds;

    public RetryAfterException(String code, String message, long retryAfterSeconds) {
      super(HttpStatus.TOO_MANY_REQUESTS, code, message);
      this.retryAfterSeconds = retryAfterSeconds;
    }

    public long retryAfterSeconds() {
      return retryAfterSeconds;
    }
  }
}
