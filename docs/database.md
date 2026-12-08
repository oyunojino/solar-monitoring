# 데이터베이스

PostgreSQL + TimescaleDB. 스키마는 Flyway로 관리합니다(`backend/schema/src/main/resources/db`).

| 위치 | 내용 |
|---|---|
| `db/migration/V1__timescaledb.sql` | TimescaleDB 확장 |
| `db/migration/V2__reference.sql` | 기준 정보 |
| `db/migration/V3__operations.sql` | 운영 기록 |
| `db/migration/V4__timeseries.sql` | 시계열, 연속 집계, 보관 정책 |
| `db/migration/V5__mlpe_peak.sql` | MLPE 순간 최대출력 열 |
| `db/seed/R__demo_seed.sql` | 데모용 가상 데이터(반복 마이그레이션). `FLYWAY_LOCATIONS`로 뺄 수 있음 |

## 기준 정보

| 테이블 | 내용 | 기능 |
|---|---|---|
| `business` | 사업자: 상호명, 종류, 유형, 사업자등록번호, 대표자, 연락처, 주소, 이메일 | MY-003 |
| `app_user` | 사용자: 아이디, 비밀번호(BCrypt), 이름, 권한, 연락처, 소속 사업자, 관리자가 고른 사업자 | AUTH-001·002, MY-002·004 |
| `user_plant` | 운영자의 담당 발전소, 고객의 본인 발전소. 관리자는 사업자 전체라 쓰지 않음 | AUTH-002 |
| `plant` | 발전소: 이름(고유), 지역, 좌표, 설비용량, 준공일, 계통 연계 방식, 계약 유형·단가·REC 가중치 | PLNT-001~003 |
| `device` | 설비: 인버터, 일사량 센서, 온도 센서 | DEV-001~003 |
| `rtu` | 발전소마다 RTU 1대 | RTU-001 |
| `mlpe_layout`, `mlpe_zone`, `mlpe_module` | MLPE 구성: 모듈 정격·스트링 수, 구역, 모듈 위치·스트링·연결 순서 | MLPE, EDIT-002 |

- 전압 기준은 계통 연계 방식으로 정합니다. 저압은 상전압, 고압은 선간전압입니다(MON-006).
- 입력 범위(이름 길이, 용량, 단가, 가중치, 정격)는 프론트 `domain/` 규칙과 같게 CHECK 제약으로도 막습니다.

### 설비

설비 관리의 설비와 모니터링·제어·시뮬레이터의 인버터는 같은 `device` 행입니다. 발전소에 연결된 인버터가 곧 모니터링 대상입니다.

- ID: 인버터 `INV-001`, 센서 `SEN-001`. 시퀀스 `device_inverter_no`, `device_sensor_no`로 붙입니다.
- 화면 이름 `INV-01`: 발전소 안 같은 종류의 순번(`plant_seq`)입니다. 미연결 설비는 순번이 없습니다.
- 온도 센서는 등록만 하고 계측값은 아직 만들지 않습니다(`sensor_measurement.temperature_c` 열만 둠).
- 가짜 API는 모니터링 인버터 ID를 `p-haessal1-inv1` 모양으로 따로 만들었습니다. 백엔드 연결(B11) 뒤에는 `INV-001` 모양이 됩니다.

## 운영 기록

| 테이블 | 내용 | 기능 |
|---|---|---|
| `alarm` | 발전소, 인버터(발전소 단위면 없음), 유형, 등급, 내용, 발생·해제 시각, 확인자·시각·조치 내용 | ALM-001·002·004, HIS-001 |
| `control_request` | 제어, 기동·정지, IV 스캔 요청: 요청자, 인버터, 항목, 설정값(JSON), 상태, 요청·종료 시각 | CTL-006, IVS-005·006, HIS-001 |
| `iv_scan_result`, `iv_scan_string` | IV 스캔 결과: 스캔 시각·일사량, 스트링별 IV 포인트(JSON) | IVS-007·008 |
| `sim_plant` | 시뮬레이터 발전소별 실행 여부, 날씨 조건 | SIM-001·003 |
| `sim_injection` | 이상 상황 주입 이력. 진행 여부는 끝 시각으로 판단 | SIM-002 |

DB 제약으로 막는 규칙:

- 해제되지 않은 같은 알람(발전소, 인버터, 유형)은 하나뿐입니다(ALM-004).
- 인버터마다 처리 중인 제어·기동정지 요청 하나, IV 스캔 하나뿐입니다(IVS-005·006).
- 진행 상태: 제어·기동정지는 `requested` → `sending` → `success`/`failure`/`timeout`, IV 스캔은 `waiting` → `running` → `completed`/`failure`.

## 시계열

모두 하이퍼테이블이며 5분 계측입니다. `time`은 계측 구간 시작 시각(09:55~10:00 구간은 09:55), `received_at`은 수신 시각입니다. 기본 키로 같은 계측의 중복 저장을 막습니다. 저장 성능을 위해 기준 정보에 대한 외래 키는 두지 않습니다.

| 테이블 | 값 | 청크 |
|---|---|---|
| `inverter_measurement` | 유효·무효전력, R·S·T 전압·전류, DC 전압·전류, 온도, 누적 전력량, 5분 구간 발전량 | 7일 |
| `sensor_measurement` | 경사면 일사량(온도 열은 비움) | 7일 |
| `mlpe_measurement` | 모듈 출력, 구간 순간 최대출력, 계측기 누적 전력량 | 7일 |
| `weather_observation` | 날씨 상태, 기온, 강수확률(시뮬레이터가 만듦) | 30일 |
| `rtu_log` | 결과, 응답 시간, 메시지. 90일 뒤 자동 삭제(RTU-002) | 1일 |

### 연속 집계

인버터별 `inverter_hourly` → `inverter_daily` → `inverter_monthly`. 일·월 경계는 한국 시간입니다.

| 열 | 내용 |
|---|---|
| `energy_kwh` | 구간 발전량 합 |
| `counted_energy_kwh` | 5분 구간 발전량 0.1kWh 이상인 구간만 더한 값(MON-010) |
| `max_kw` | 최대출력 |
| `samples` | 계측 수 |

- 실시간 집계라 아직 반영되지 않은 최근 구간도 조회됩니다.
- 0.1kWh 기준은 자체 설정값입니다. 바꾸려면 집계를 다시 만드는 마이그레이션이 필요합니다.
- 최대출력의 처음 발생 시각과 가동률(PMON-013)은 원자료에서 계산합니다.
- 갱신 정책은 최근 구간만 다룹니다. 시뮬레이터가 과거 데이터를 채우면 그 구간을 직접 갱신합니다(B4).

## 데모 데이터

프론트 가짜 API(`frontend/src/mocks/data`)와 같은 가상 값입니다. 사업자 2곳, 발전소 10곳, 체험 계정 3개(비밀번호 `demo1234`), 설비 86대(인버터 65, 센서 21, 미연결 2), RTU 10대, MLPE 발전소 2곳(모듈 48개씩)입니다. 계측값은 시뮬레이터가 만듭니다.
