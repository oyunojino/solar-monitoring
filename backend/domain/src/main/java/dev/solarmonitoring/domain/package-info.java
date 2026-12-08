/**
 * 상태 판정, 단위·소수점, 입력 검사 규칙. api, ingest, simulator가 함께 쓴다.
 *
 * <p>프론트 {@code frontend/src/domain}과 같은 규칙이며 테스트 사례도 같다. 시각 경계(일, 월, 시간대)는 한국 시간이다. 값은 반올림 전 원값으로
 * 계산하고 표시 형식은 화면이 정한다.
 */
package dev.solarmonitoring.domain;
