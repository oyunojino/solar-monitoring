-- MLPE 모듈 구간 순간 최대출력 (MLPE-003·006 최대출력량). 5분 평균 출력보다 조금 높다.
ALTER TABLE mlpe_measurement ADD COLUMN peak_w double precision;
