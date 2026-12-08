-- 기준 정보: 사업자, 사용자, 발전소, 설비, RTU, MLPE 구성
-- 글자 ID(사업자 biz-*, 사용자 u-*, 발전소 p-*)는 가짜 API와 같은 모양을 쓴다.

-- 사업자 (MY-003)
CREATE TABLE business (
  id             text PRIMARY KEY,
  name           text NOT NULL UNIQUE,
  kind           text NOT NULL,          -- 사업자 종류: 법인, 개인
  category       text NOT NULL,          -- 사업자 유형: 발전사업자 등
  registration_no text NOT NULL,
  representative text NOT NULL,
  phone          text NOT NULL,
  address        text NOT NULL,
  email          text NOT NULL
);

-- 사용자 (AUTH-001·002, MY-002·004)
CREATE TABLE app_user (
  id                   text PRIMARY KEY,
  login_id             text NOT NULL UNIQUE,
  password_hash        text NOT NULL,      -- BCrypt
  name                 text NOT NULL,
  role                 text NOT NULL CHECK (role IN ('admin', 'operator', 'customer')),
  phone                text NOT NULL,
  email                text NOT NULL,
  business_id          text NOT NULL REFERENCES business (id),
  -- 관리자가 마지막으로 고른 조회 기준 사업자 (MY-004). 운영자·고객은 쓰지 않는다.
  selected_business_id text REFERENCES business (id),
  active               boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- 발전소 기본 정보·계약 (PLNT-001 ~ 003)
-- 범위는 프론트 domain/plant/profile.ts와 같다. 전압 기준은 연계 방식으로 정한다(저압: 상전압, 고압: 선간전압).
CREATE TABLE plant (
  id            text PRIMARY KEY,
  business_id   text NOT NULL REFERENCES business (id),
  name          text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 30),
  region        text NOT NULL CHECK (char_length(region) BETWEEN 1 AND 40),  -- 시도 + 시군구
  latitude      double precision NOT NULL,
  longitude     double precision NOT NULL,
  capacity_kw   numeric(6, 1) NOT NULL CHECK (capacity_kw BETWEEN 0.1 AND 10000),
  installed_on  date NOT NULL,
  grid_type     text NOT NULL CHECK (grid_type IN ('high', 'low')),
  contract_type text NOT NULL CHECK (contract_type IN ('fixed', 'spot')),
  -- 고정가격계약 단가(원/kWh). 현물은 SMP가 변하므로 없다.
  unit_price    numeric(5, 1) CHECK (unit_price BETWEEN 0 AND 1000),
  rec_weight    numeric(2, 1) NOT NULL CHECK (rec_weight BETWEEN 0.1 AND 5),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((contract_type = 'fixed') = (unit_price IS NOT NULL))
);

CREATE INDEX plant_business_idx ON plant (business_id);

-- 운영자의 담당 발전소, 고객의 본인 발전소 (AUTH-002). 관리자는 사업자 전체라 쓰지 않는다.
CREATE TABLE user_plant (
  user_id  text NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  plant_id text NOT NULL REFERENCES plant (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, plant_id)
);

-- 설비 (DEV-001 ~ 003). 발전소에 연결된 인버터가 모니터링·제어·시뮬레이터 대상이다.
-- ID는 인버터 INV-001, 센서 SEN-001(아래 일련번호). 화면 이름 INV-01은 발전소 안 순번(plant_seq)으로 붙인다.
CREATE SEQUENCE device_inverter_no;
CREATE SEQUENCE device_sensor_no;

CREATE TABLE device (
  id         text PRIMARY KEY,
  type       text NOT NULL CHECK (type IN ('inverter', 'irradiance_sensor', 'temperature_sensor')),
  model      text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 30),
  rated_kw   numeric(5, 1) CHECK (rated_kw BETWEEN 0.1 AND 1000),  -- 인버터 정격. 센서는 없다.
  plant_id   text REFERENCES plant (id) ON DELETE SET NULL,      -- 없으면 미연결
  plant_seq  integer CHECK (plant_seq >= 1),                     -- 발전소 안 같은 종류 순번
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((type = 'inverter') = (rated_kw IS NOT NULL)),
  CHECK ((plant_id IS NULL) = (plant_seq IS NULL)),
  UNIQUE (plant_id, type, plant_seq)
);

CREATE INDEX device_plant_idx ON device (plant_id);

-- RTU (RTU-001). 발전소마다 1대
CREATE SEQUENCE rtu_no;

CREATE TABLE rtu (
  id       text PRIMARY KEY,
  name     text NOT NULL UNIQUE,                                          -- RTU-001
  plant_id text NOT NULL UNIQUE REFERENCES plant (id) ON DELETE CASCADE
);

-- MLPE 구성 (MLPE-001 ~ 007, EDIT-002). 구성이 없으면 MLPE 미설치 발전소다.
CREATE TABLE mlpe_layout (
  plant_id     text PRIMARY KEY REFERENCES plant (id) ON DELETE CASCADE,
  rated_w      integer NOT NULL CHECK (rated_w > 0),   -- 모듈 정격(W)
  string_count integer NOT NULL CHECK (string_count >= 0)
);

CREATE TABLE mlpe_zone (
  plant_id   text NOT NULL REFERENCES mlpe_layout (plant_id) ON DELETE CASCADE,
  id         text NOT NULL,                             -- z1
  name       text NOT NULL,
  rows       integer NOT NULL CHECK (rows >= 1),
  cols       integer NOT NULL CHECK (cols >= 1),
  sort_order integer NOT NULL,
  PRIMARY KEY (plant_id, id)
);

CREATE TABLE mlpe_module (
  plant_id     text NOT NULL,
  id           text NOT NULL,                           -- M01
  no           integer NOT NULL CHECK (no >= 1),
  zone_id      text NOT NULL,
  row_no       integer NOT NULL CHECK (row_no >= 0),    -- 0부터
  col_no       integer NOT NULL CHECK (col_no >= 0),
  string_no    integer NOT NULL CHECK (string_no >= 1),
  string_order integer NOT NULL CHECK (string_order >= 1),  -- 스트링 안 연결 순서
  PRIMARY KEY (plant_id, id),
  UNIQUE (plant_id, no),
  UNIQUE (plant_id, zone_id, row_no, col_no),
  UNIQUE (plant_id, string_no, string_order),
  FOREIGN KEY (plant_id, zone_id) REFERENCES mlpe_zone (plant_id, id) ON DELETE CASCADE
);
