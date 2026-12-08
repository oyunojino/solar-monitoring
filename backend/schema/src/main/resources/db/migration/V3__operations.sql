-- 운영 기록: 알람, 제어·IV 스캔 요청, 시뮬레이터 설정과 이상 주입 이력

-- 알람 (ALM-001·002·004, HIS-001)
CREATE TABLE alarm (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plant_id    text NOT NULL REFERENCES plant (id) ON DELETE CASCADE,
  device_id   text REFERENCES device (id),     -- 인버터 알람이면 인버터, 발전소 단위 알람이면 없다
  type        text NOT NULL CHECK (type IN ('comm_loss', 'grid_fault', 'inverter_fault', 'low_generation')),
  level       text NOT NULL CHECK (level IN ('critical', 'warning', 'info')),
  message     text NOT NULL,                   -- 예: INV-03 통신 두절
  detail      text,                            -- 발전소 단위 알람 내용. 예: 정전 감지
  occurred_at timestamptz NOT NULL,
  resolved_at timestamptz,                     -- 정상 상태 10분 유지 시 해제
  ack_by      text REFERENCES app_user (id),
  ack_at      timestamptz,
  ack_memo    varchar(500),
  CHECK ((ack_by IS NULL) = (ack_at IS NULL)),
  CHECK (resolved_at IS NULL OR resolved_at >= occurred_at)
);

-- 해제 전에는 같은 알람을 다시 만들지 않는다 (ALM-004)
CREATE UNIQUE INDEX alarm_active_unique
  ON alarm (plant_id, coalesce(device_id, ''), type)
  WHERE resolved_at IS NULL;

CREATE INDEX alarm_plant_time_idx ON alarm (plant_id, occurred_at DESC);
CREATE INDEX alarm_unacked_idx ON alarm (plant_id) WHERE ack_at IS NULL;

-- 제어, 기동·정지, IV 스캔 요청 (CTL-006, IVS-005·006, HIS-001)
-- 진행 상태: 제어·기동정지는 요청 → 전송 → 성공/실패/시간초과, IV 스캔은 대기 → 진행 → 완료/실패
CREATE TABLE control_request (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plant_id     text NOT NULL REFERENCES plant (id) ON DELETE CASCADE,
  device_id    text NOT NULL REFERENCES device (id),
  requested_by text NOT NULL REFERENCES app_user (id),
  item         text NOT NULL CHECK (item IN ('active_power', 'reactive_power', 'power_factor',
                                             'iv_scan', 'inverter_start', 'inverter_stop')),
  setting      jsonb,                          -- 프론트 ControlSetting. 기동·정지와 IV 스캔은 없다
  status       text NOT NULL,
  requested_at timestamptz NOT NULL,
  finished_at  timestamptz,
  CHECK (
    CASE WHEN item = 'iv_scan'
      THEN status IN ('waiting', 'running', 'completed', 'failure')
      ELSE status IN ('requested', 'sending', 'success', 'failure', 'timeout')
    END
  ),
  CHECK ((finished_at IS NULL) = (status IN ('requested', 'sending', 'waiting', 'running')))
);

-- 처리 중 중복 요청 차단 (IVS-005·006): 인버터마다 처리 중인 제어 하나, IV 스캔 하나
CREATE UNIQUE INDEX control_pending_unique
  ON control_request (device_id)
  WHERE item <> 'iv_scan' AND status IN ('requested', 'sending');
CREATE UNIQUE INDEX iv_scan_pending_unique
  ON control_request (device_id)
  WHERE item = 'iv_scan' AND status IN ('waiting', 'running');

CREATE INDEX control_plant_time_idx ON control_request (plant_id, requested_at DESC);
CREATE INDEX control_device_time_idx ON control_request (device_id, requested_at DESC);

-- IV 스캔 결과 (IVS-007·008)
CREATE TABLE iv_scan_result (
  control_id     bigint PRIMARY KEY REFERENCES control_request (id) ON DELETE CASCADE,
  scanned_at     timestamptz NOT NULL,
  irradiance_wm2 double precision NOT NULL
);

CREATE TABLE iv_scan_string (
  control_id      bigint NOT NULL REFERENCES iv_scan_result (control_id) ON DELETE CASCADE,
  string_no       integer NOT NULL CHECK (string_no >= 1),        -- 인버터 안 번호(스트링 1)
  plant_string_no integer NOT NULL CHECK (plant_string_no >= 1),  -- 발전소 전체 번호(S-013)
  points          jsonb NOT NULL,                                 -- [{"v": 0, "i": 9.1}, ...]
  PRIMARY KEY (control_id, string_no)
);

-- 시뮬레이터 발전소 설정 (SIM-001·003)
CREATE TABLE sim_plant (
  plant_id text PRIMARY KEY REFERENCES plant (id) ON DELETE CASCADE,
  running  boolean NOT NULL DEFAULT true,
  since    timestamptz,                         -- 마지막 시작·정지 시각. 처음부터 실행 중이면 없다
  weather  text NOT NULL DEFAULT 'auto' CHECK (weather IN ('auto', '맑음', '구름많음', '흐림', '비'))
);

-- 이상 상황 주입 이력 (SIM-002). 진행 여부는 끝 시각으로 판단한다.
CREATE TABLE sim_injection (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plant_id     text NOT NULL REFERENCES plant (id) ON DELETE CASCADE,
  target_kind  text NOT NULL CHECK (target_kind IN ('inverter', 'rtu')),
  device_id    text REFERENCES device (id),     -- 대상이 인버터일 때
  type         text NOT NULL CHECK (type IN ('fault', 'delay', 'duplicate')),
  started_at   timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  requested_by text NOT NULL REFERENCES app_user (id),
  CHECK ((target_kind = 'inverter') = (device_id IS NOT NULL)),
  CHECK (type <> 'fault' OR target_kind = 'inverter'),  -- 장애는 인버터에만
  CHECK (ends_at > started_at)
);

CREATE INDEX sim_injection_plant_time_idx ON sim_injection (plant_id, started_at DESC);
