# 작업 지침

태양광 발전소 모니터링 웹. 개인 포트폴리오이며 레포는 공개 상태다.

## 문서
- 기능과 판정 기준: `docs/feature-spec.md` (구현의 기준)
- 단계별 계획: `docs/plan.md`
- 화면 목업과 색상 토큰: `docs/design/`
- 전체 구성: `docs/architecture.md`
- 테이블 구성: `docs/database.md`

## 범위
프론트엔드(`frontend/`)는 완료했다. 지금은 백엔드(`backend/`)를 `docs/plan.md`의 B 단계로 구현한다.

## 백엔드 기술
Java 21, Spring Boot, Gradle(Kotlin DSL) 멀티모듈(`domain`, `api`, `ingest`, `simulator`), PostgreSQL + TimescaleDB, Redis, Kafka, Flyway, JUnit + Testcontainers.
구성과 결정 사항은 `docs/architecture.md`를 따른다. 프론트 응답 타입(`frontend/src/api/types.ts`)과 가짜 API 경로가 API 약속이며, 바꿔야 하면 먼저 묻는다.

## 프론트엔드 기술
Next.js(App Router), TypeScript, TanStack Query, Zustand, Tailwind CSS v4 + CSS 변수(필요하면 CSS Modules), ECharts, MSW, Vitest.
패키지 매니저는 Yarn 4(`frontend/`에서 `yarn`)를 쓴다. Tailwind 색상은 디자인 토큰만 쓴다(`bg-sf`, `text-tx` 등).
업무 API는 Spring Boot가 맡을 예정이므로 Next.js에 업무 API를 만들지 않는다. 백엔드 전까지는 MSW를 쓴다.

## 진행 방식
- `docs/plan.md`의 단계를 한 번에 하나씩 진행한다.
- 단계를 시작하기 전에 작업 계획을 보여 주고 확인을 받는다.
- 기능이 완성되면 린트, 테스트, 빌드를 통과시킨 뒤 커밋하고 push한다. 큰 단계는 기능별로 나눠 커밋한다.
- 커밋 메시지: `type(scope): 한글 설명` (feat, fix, chore, docs, test, refactor). scope는 `frontend`, `backend`, `simulator`, `ci` 등
- 단계가 끝나면 `README.md`의 체크리스트를 갱신하고 결과를 보고한 뒤, 확인 전에는 다음 단계로 가지 않는다.

## 규칙
- 회사 코드, 실데이터, 고객사 이름, 로고, 내부 명칭, 접속 정보를 넣지 않는다. 데이터는 모두 가상이다.
- 목업의 화면 구성과 색상 토큰을 따르되, 인라인 스타일은 옮기지 말고 컴포넌트와 Tailwind(필요하면 CSS Modules)로 다시 작성한다.
- 상태 판정, 단위, 소수점 표시 규칙은 기능 정의서를 따르고 테스트를 작성한다.
- 상태는 색만으로 구분하지 않고 아이콘이나 글자를 함께 쓴다.
- 정의서와 목업이 다르거나 기준이 없으면 임의로 정하지 말고 묻는다.
