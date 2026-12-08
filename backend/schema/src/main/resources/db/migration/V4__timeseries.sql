-- 시계열 계측값 (TimescaleDB 하이퍼테이블). 시뮬레이터가 5분마다 보내고 수집 서비스가 저장한다.
-- time은 계측 구간 시각, received_at은 수신 시각이다. 기본 키로 같은 계측의 중복 저장을 막는다.
-- 조회·저장 성능을 위해 기준 정보 테이블에 대한 외래 키는 두지 않는다.

-- 인버터 (MON-001·009~017, CTL-005·007, PNT-001)
CREATE TABLE inverter_measurement (
  time             timestamptz NOT NULL,
  device_id        text NOT NULL,
  plant_id         text NOT NULL,
  active_kw        double precision NOT NULL,
  reactive_kvar    double precision NOT NULL,
  voltage_r        double precision NOT NULL,
  voltage_s        double precision NOT NULL,
  voltage_t        double precision NOT NULL,
  current_r        double precision NOT NULL,
  current_s        double precision NOT NULL,
  current_t        double precision NOT NULL,
  dc_voltage_v     double precision NOT NULL,
  dc_current_a     double precision NOT NULL,
  temperature_c    double precision NOT NULL,
  total_energy_kwh double precision NOT NULL,  -- 설치 이후 누적 전력량 (MON-017)
  energy_kwh       double precision NOT NULL,  -- 5분 구간 발전량 (MON-010)
  received_at      timestamptz NOT NULL,
  PRIMARY KEY (device_id, time)
);
SELECT create_hypertable('inverter_measurement', by_range('time', INTERVAL '7 days'));
CREATE INDEX inverter_measurement_plant_idx ON inverter_measurement (plant_id, time DESC);

-- 센서 (MON-003). 온도 센서 값은 아직 만들지 않는다(열만 둔다).
CREATE TABLE sensor_measurement (
  time           timestamptz NOT NULL,
  device_id      text NOT NULL,
  plant_id       text NOT NULL,
  irradiance_wm2 double precision,    -- 경사면 일사량
  temperature_c  double precision,
  received_at    timestamptz NOT NULL,
  PRIMARY KEY (device_id, time)
);
SELECT create_hypertable('sensor_measurement', by_range('time', INTERVAL '7 days'));
CREATE INDEX sensor_measurement_plant_idx ON sensor_measurement (plant_id, time DESC);

-- MLPE 모듈 (MLPE-003~006)
CREATE TABLE mlpe_measurement (
  time            timestamptz NOT NULL,
  plant_id        text NOT NULL,
  module_id       text NOT NULL,
  power_w         double precision NOT NULL,
  total_energy_wh double precision NOT NULL,  -- 계측기 누적 전력량(실발전량 계산용)
  received_at     timestamptz NOT NULL,
  PRIMARY KEY (plant_id, module_id, time)
);
SELECT create_hypertable('mlpe_measurement', by_range('time', INTERVAL '7 days'));

-- 날씨 (MON-005, CTL-003, IVS-001). 시뮬레이터가 만든다.
CREATE TABLE weather_observation (
  time                      timestamptz NOT NULL,
  plant_id                  text NOT NULL,
  condition                 text NOT NULL CHECK (condition IN ('맑음', '구름많음', '흐림', '비')),
  temperature_c             double precision NOT NULL,
  precipitation_probability integer NOT NULL CHECK (precipitation_probability BETWEEN 0 AND 100),
  PRIMARY KEY (plant_id, time)
);
SELECT create_hypertable('weather_observation', by_range('time', INTERVAL '30 days'));

-- RTU 통신 로그 (RTU-002). 90일 보관
CREATE TABLE rtu_log (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  time        timestamptz NOT NULL,
  rtu_id      text NOT NULL,
  type        text NOT NULL DEFAULT 'periodic' CHECK (type IN ('periodic')),
  result      text NOT NULL CHECK (result IN ('success', 'failure', 'duplicate')),
  response_ms integer CHECK (response_ms >= 0),  -- 실패면 없다
  message     text NOT NULL,
  PRIMARY KEY (id, time),
  CHECK (result <> 'failure' OR response_ms IS NULL)
);
SELECT create_hypertable('rtu_log', by_range('time', INTERVAL '1 day'));
CREATE INDEX rtu_log_rtu_time_idx ON rtu_log (rtu_id, time DESC);
SELECT add_retention_policy('rtu_log', drop_after => INTERVAL '90 days');

-- 인버터 기간 집계 (PMON-002~011). 일·월 경계는 한국 시간이다.
-- counted_energy_kwh: 5분 구간 발전량이 0.1kWh 이상인 구간만 더한 값 (MON-010, 자체 설정값).
-- 기준값을 바꾸려면 집계를 다시 만드는 마이그레이션이 필요하다.
-- 최대출력의 처음 발생 시각과 가동률(PMON-013)은 원자료에서 계산한다.
-- 실시간 집계(materialized_only = false)라 아직 반영되지 않은 최근 구간도 조회된다.
CREATE MATERIALIZED VIEW inverter_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
SELECT time_bucket(INTERVAL '1 hour', time) AS bucket,
       plant_id,
       device_id,
       sum(energy_kwh)                               AS energy_kwh,
       sum(energy_kwh) FILTER (WHERE energy_kwh >= 0.1) AS counted_energy_kwh,
       max(active_kw)                                AS max_kw,
       count(*)                                      AS samples
FROM inverter_measurement
GROUP BY 1, 2, 3
WITH NO DATA;

CREATE MATERIALIZED VIEW inverter_daily
WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
SELECT time_bucket(INTERVAL '1 day', bucket, 'Asia/Seoul') AS bucket,
       plant_id,
       device_id,
       sum(energy_kwh)         AS energy_kwh,
       sum(counted_energy_kwh) AS counted_energy_kwh,
       max(max_kw)             AS max_kw,
       sum(samples)            AS samples
FROM inverter_hourly
GROUP BY 1, 2, 3
WITH NO DATA;

CREATE MATERIALIZED VIEW inverter_monthly
WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
SELECT time_bucket(INTERVAL '1 month', bucket, 'Asia/Seoul') AS bucket,
       plant_id,
       device_id,
       sum(energy_kwh)         AS energy_kwh,
       sum(counted_energy_kwh) AS counted_energy_kwh,
       max(max_kw)             AS max_kw,
       sum(samples)            AS samples
FROM inverter_daily
GROUP BY 1, 2, 3
WITH NO DATA;

-- 최근 구간을 주기적으로 반영한다. 시뮬레이터가 채운 과거 데이터는 그때 직접 갱신한다(B4).
SELECT add_continuous_aggregate_policy('inverter_hourly',
  start_offset => INTERVAL '3 days', end_offset => INTERVAL '1 hour',
  schedule_interval => INTERVAL '15 minutes');
SELECT add_continuous_aggregate_policy('inverter_daily',
  start_offset => INTERVAL '7 days', end_offset => INTERVAL '1 day',
  schedule_interval => INTERVAL '1 hour');
SELECT add_continuous_aggregate_policy('inverter_monthly',
  start_offset => INTERVAL '3 months', end_offset => INTERVAL '1 month',
  schedule_interval => INTERVAL '1 day');
