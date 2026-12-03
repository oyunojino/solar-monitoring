# 아키텍처

## 데이터 흐름

```mermaid
flowchart LR
  SIM[시뮬레이터] --> MQ[메시지 브로커]
  MQ --> ING[수집 서비스]
  ING --> TS[(PostgreSQL + TimescaleDB)]
  ING --> RD[(Redis)]
  TS --> API[Spring Boot API]
  RD --> API
  API -->|REST, SSE| WEB[Next.js]
  API -->|제어, IV 스캔 요청| SIM
```

## 역할

| 구성 | 역할 |
|---|---|
| 시뮬레이터 | 가상 인버터·센서 데이터 생성, 이상 상황 주입, 제어 요청 응답 |
| 수집 서비스 | 수신 데이터 검증·저장, 상태 판정, 알람 생성 |
| TimescaleDB | 설비·사용자 정보와 시계열 계측값 저장 |
| Redis | 설비별 최신값 |
| API | 인증, 조회, 제어 요청, 실시간 알람(SSE) |
| 웹 | 화면 표시. DB에 직접 접근하지 않음 |

## 프론트엔드

Next.js(App Router), TypeScript, TanStack Query, Zustand, Tailwind CSS v4(+ CSS Modules), ECharts, MSW, Vitest, Yarn 4

백엔드가 만들어지기 전에는 MSW 가짜 API로 개발합니다. 응답 타입은 이후 API와 테이블 설계의 기준으로 사용합니다.

## 미정

- 메시지 브로커: Kafka 또는 RabbitMQ(MQTT)
- 시뮬레이터 언어: Python 또는 Java
- 배포 환경
