# 아키텍처

## 데이터 흐름

```mermaid
flowchart LR
  SIM[시뮬레이터] -->|RTU 보고| K[Kafka]
  TS -.->|설정 읽기 전용| SIM
  K --> ING[수집 서비스 ingest]
  ING --> TS[(PostgreSQL + TimescaleDB)]
  ING --> RD[(Redis)]
  ING -->|알람 이벤트| K
  TS --> API[API 서비스]
  RD --> API
  K -->|알람 이벤트, 명령 결과| API
  API -->|제어, IV 스캔, 기동정지 명령| K
  K -->|명령| SIM
  API -->|REST, SSE| WEB[Next.js]
```

## 역할

| 구성 | 역할 |
|---|---|
| 시뮬레이터 | 가상 인버터·센서·MLPE 데이터와 날씨 생성, 과거 데이터 채우기, 이상 상황 주입, 제어 명령 응답 |
| Kafka | 시뮬레이터, 수집 서비스, API 사이의 메시지 전달 |
| 수집 서비스 | 수신 데이터 검증(중복·지연)·저장, 통신·상태 판정, 알람 생성·해제 |
| TimescaleDB | 설비·사용자 정보와 시계열 계측값 저장, 시간·일·월 집계 |
| Redis | 설비별 최신값, 리프레시 토큰 |
| API | 인증, 권한별 조회, 제어 요청, 실시간 알람(SSE) |
| 웹 | 화면 표시. DB에 직접 접근하지 않음 |

## 프론트엔드

Next.js(App Router), TypeScript, TanStack Query, Zustand, Tailwind CSS v4(+ CSS Modules), ECharts, MSW, Vitest, Yarn 4

백엔드가 만들어지기 전에는 MSW 가짜 API로 개발합니다. 응답 타입(`frontend/src/api/types.ts`)은 API와 테이블 설계의 기준으로 사용합니다.

## 백엔드

Java 21, Spring Boot 4, Gradle(Kotlin DSL) 멀티모듈 하나로 구성합니다. 앱 포트는 api 8080, ingest 8081, simulator 8082입니다.

| 모듈 | 종류 | 내용 |
|---|---|---|
| `domain` | 라이브러리 | 상태 판정, 입력 검사 규칙. 프론트 `domain/`과 같은 테스트 사례로 확인. 시각 경계는 한국 시간, 표시 형식은 화면 몫 |
| `schema` | 리소스 | Flyway 마이그레이션. 실행은 `api`가 맡음 |
| `test-support` | 테스트 | Testcontainers 컨테이너 설정(이미지 버전은 `compose.yaml`과 같게) |
| `api` | 앱 | 인증, 조회, 제어 요청, SSE |
| `ingest` | 앱 | Kafka 소비, 저장, 판정, 알람 |
| `simulator` | 앱 | 가상 발전 설비, 이상 상황 주입, 명령 응답 |

- 기준 정보(사업자, 사용자, 발전소, 설비, RTU, MLPE 구성)는 JPA, 시계열 조회·집계는 SQL(JdbcTemplate)로 다룹니다.
- 테이블 구성은 [데이터베이스](database.md)에 정리합니다. 스키마는 Flyway로 관리합니다. 계측·RTU 로그는 하이퍼테이블, 기간 조회는 연속 집계를 씁니다. RTU 로그는 90일 보관합니다.
- 로그인: 액세스 토큰은 Bearer 헤더, 리프레시 토큰은 HttpOnly 쿠키로 주고 Redis에 저장합니다.
- 오류 응답은 `{ "code": "...", "message": "..." }` 형식입니다.
- 테스트: JUnit, Testcontainers(PostgreSQL·TimescaleDB, Kafka, Redis)
- 로컬 실행: Docker Compose로 TimescaleDB, Redis, Kafka(단일 노드)를 띄웁니다.
- 계측 주기는 5분입니다. 시뮬레이터는 처음 실행할 때 약 13개월치 과거 데이터를 채웁니다(연간 조회, 전년 대비용).

## 시뮬레이터

- **발전 모델**: 프론트 가짜 API와 같은 결정적 모델입니다(일사 곡선, 계절, 발전소·날짜별 날씨, 인버터 트립). 같은 발전소·인버터·시각이면 같은 값이 나옵니다.
- **DB 읽기**: 발전소, 연결된 인버터·일사량 센서, RTU, MLPE 구성, `sim_plant`(실행 여부·고정 날씨), `sim_injection`(이상 상황 주입)을 1분마다 읽습니다. 연결은 읽기 전용이며 DB에 쓰지 않습니다. 계측값은 Kafka로만 보냅니다.
- **데모 시나리오**: 발전소별 발전 성능, 출력 저하 인버터, MLPE 그늘 모듈, 시작 시각 기준 이상 상황(통신 두절, 정전)을 `simulator/src/main/resources/application.yaml`에 둡니다. `SIMULATOR_DEMO_ANOMALIES=false`로 이상 상황을 끌 수 있습니다.
- **실시간 전송**: 5분 구간이 끝나고 12초 뒤 실행 중인 발전소마다 RTU 보고 하나를 보냅니다.
- **과거 채우기**: "오늘 0시 - 13개월", 설치일, 마지막 저장 구간 중 가장 늦은 시점부터 지금까지 채웁니다. 누적 전력량은 설치일부터 모델로 계산한 값(저장된 값이 있으면 그 값)에서 이어집니다. 13개월 10개 발전소(약 114만 건)는 2분 안쪽입니다.
- **이상 상황 주입**: 장애는 인버터 상태 `fault`와 출력 0, 지연은 보고(또는 인버터 계측)를 붙잡았다가 끝나는 시각에 보내고, 중복은 같은 보고를 1초 뒤 한 번 더 보냅니다. 정지한 발전소는 보내지 않고, 통신 두절된 인버터는 보고에서 빠집니다.

### RTU 보고 메시지

토픽 `telemetry`(파티션 3, 보관 3일), 키는 발전소 ID, 값은 JSON(zstd 압축)입니다. 시각은 ISO-8601 UTC, 계측값은 소수 셋째 자리까지입니다.

| 필드 | 내용 |
|---|---|
| `plantId`, `rtuId` | 발전소, RTU |
| `intervalStart`, `intervalEnd` | 5분 구간. 계측 테이블의 `time`은 구간 시작으로 저장합니다 |
| `sentAt` | 수신 시각(구간 끝 + 12초, 지연 주입이면 풀린 시각) |
| `retried` | 첫 시도가 시간초과로 실패하고 재시도로 받음(RTU 로그 실패 1건 + 성공 1건) |
| `backfill` | 과거 채우기로 보낸 보고 |
| `inverters[]` | `deviceId`, `state`(normal·fault), `activeKw`, `reactiveKvar`, `voltageR/S/T`, `currentR/S/T`, `dcVoltageV`, `dcCurrentA`, `temperatureC`, `totalEnergyKwh`, `energyKwh` |
| `sensors[]` | 일사량 센서 `deviceId`, `irradianceWm2` |
| `mlpe[]` | `moduleId`, `powerW`, `peakW`(구간 순간 최대), `totalEnergyWh`(계측기 누적) |
| `weather` | `condition`(맑음·구름많음·흐림·비), `temperatureC`, `precipitationProbability` |

## 결정 사항

| 항목 | 결정 | 이유 |
|---|---|---|
| 메시지 브로커 | Kafka | 계측 스트림 처리, 수집·API 소비자 분리 |
| 시뮬레이터 언어 | Java(Spring Boot) | 백엔드와 같은 빌드·도메인 모듈 공유 |
| 서비스 구성 | API와 수집 서비스 분리 | 조회 부하와 수집 처리를 따로 운영 |
| 시뮬레이터 설정 | DB에서 읽기 전용으로 읽음 | 설정 변경은 API가 DB에 쓰고, 시뮬레이터는 계측값을 Kafka로만 보냄 |
| 데모 이상 상황 | 시뮬레이터 시작 시각 기준으로 계속 유지, 끌 수 있음 | 가짜 API 데모와 같은 화면(통신 두절, 정전 알람)을 바로 보여 줌 |
| 날씨 | 시뮬레이터가 만든 날씨 사용 | 발전소가 가상이라 일사량·발전량과 날씨를 맞춤. 외부 Open API는 날씨 제공 인터페이스로 나중에 연결 가능 |

## 미정

- 배포 환경 (지금 데모는 Vercel + MSW)
