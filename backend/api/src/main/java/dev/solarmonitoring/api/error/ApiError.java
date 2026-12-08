package dev.solarmonitoring.api.error;

/** 오류 응답 본문. 프론트 ApiErrorBody와 같다. */
public record ApiError(String code, String message) {}
