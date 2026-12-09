# solar-monitoring

태양광 발전소의 실시간 상태와 발전량을 확인하고 설비를 관리하는 웹 서비스입니다.
개인 포트폴리오 프로젝트이며, 모든 발전소·사업자·계측 데이터는 가상입니다.

**데모: https://solar-monitoring-demo.vercel.app**
로그인 화면의 체험 계정 버튼(관리자, 운영자, 고객)으로 바로 들어갈 수 있습니다. 비밀번호는 `demo1234`입니다.
백엔드 없이 브라우저 안의 가짜 API(MSW)가 데이터를 만듭니다.

## 주요 기능

- 통합 대시보드, 실시간 모니터링, 기간별 발전량 분석
- MLPE(모듈 단위) 모니터링과 구성 편집
- 인버터 제어, IV 스캔, 기동·정지 (시뮬레이터 대상)
- 알람·제어 이력, 설비 포인트, RTU 통신 이력
- 관리자·운영자·고객 권한 분리, 다크/화이트 모드, 반응형 화면

## 화면

| 통합 대시보드 | 실시간 모니터링 |
|---|---|
| ![통합 대시보드](docs/images/dashboard.png) | ![실시간 모니터링](docs/images/realtime.png) |
| **MLPE 정보** | **시스템 관리: 시뮬레이터** |
| ![MLPE 정보](docs/images/mlpe.png) | ![시뮬레이터](docs/images/simulator.png) |

| 모바일(화이트 모드) | | |
|---|---|---|
| ![대시보드 모바일](docs/images/mobile-dashboard.png) | ![실시간 모바일](docs/images/mobile-realtime.png) | ![발전소 모니터링 모바일](docs/images/mobile-plants.png) |

## 기술 구성

| 영역 | 기술 |
|---|---|
| 프론트엔드 | Next.js(App Router), TypeScript, TanStack Query, Zustand, Tailwind CSS v4, ECharts |
| 가짜 API·테스트 | MSW, Vitest, Testing Library, JUnit, Testcontainers, GitHub Actions |
| 백엔드 (진행 중) | Java 21, Spring Boot 4, JPA, Flyway, Gradle |
| DB (예정) | PostgreSQL + TimescaleDB |
| 캐시 (예정) | Redis |
| 메시징 (예정) | Kafka |
| 시뮬레이터 | Java (Spring Boot) |

## 디렉터리

```
frontend/    웹 화면
backend/     API, 수집 서비스, 시뮬레이터 (진행 중)
docs/        기능 정의서, 아키텍처, 화면 목업
```

`frontend/src` 안은 다음처럼 나눴습니다.

```
app/         라우트(App Router). 화면 조립만 한다
features/    화면 단위 컴포넌트, 조회 훅(TanStack Query), 주소 조건
domain/      상태 판정, 단위·소수점, 입력 검사 규칙. 화면과 가짜 API가 함께 쓴다
api/         API 클라이언트(토큰 갱신, 오류 형식)와 응답 타입
mocks/       가짜 API(MSW). 결정적인 가상 발전 모델로 실시간·기간 값이 서로 맞는다
components/  공통 UI(표, 패널, 탭, 대화상자, 차트)
```

## 진행 상황

### 프론트엔드


- [x] 0. 레포지토리 초기화, 문서
- [x] 1. 프론트엔드 프로젝트 설정, 테마, CI
- [x] 2. 공통 레이아웃, 공통 컴포넌트, 가짜 API
- [x] 3. 로그인, 권한
- [x] 4. 통합 대시보드
- [x] 5. 실시간 모니터링
- [x] 6. 발전소 모니터링
- [x] 7. 알람·제어 이력, 실시간 알람
- [x] 8. 발전소 제어
- [x] 9. IV 스캔·기동정지
- [x] 10. 설비 포인트, RTU 통신 이력
- [x] 11. MLPE 정보
- [x] 12. 발전소·설비 관리, MLPE 편집
- [x] 13. 마이페이지, 시뮬레이터 화면
- [x] 14. 반응형·테마·권한 점검
- [x] 15. 데모 배포

### 백엔드

- [x] B0. 문서: 아키텍처 결정 사항, 백엔드 계획
- [x] B1. 프로젝트 설정, Docker Compose, CI
- [x] B2. 테이블 설계
- [x] B3. 판정 규칙 모듈
- [x] B4. 시뮬레이터
- [x] B5. 수집 서비스
- [x] B6. 인증·권한
- [x] B7. 조회 API
- [x] B8. 실시간 알람
- [x] B9. 제어, IV 스캔, 기동·정지
- [x] B10. 관리 API
- [x] B11. 프론트 연결
- [x] B12. 배포

## 실행

Node 26, Yarn 4(레포에 포함)가 필요합니다.

```bash
cd frontend
yarn install
yarn dev        # http://localhost:3000
yarn lint && yarn format:check && yarn typecheck && yarn test && yarn build
```

### 백엔드

Java 21과 Docker가 필요합니다.

```bash
cd backend
docker compose up -d            # TimescaleDB, Redis, Kafka
./gradlew :api:bootRun          # http://localhost:8080 (ingest 8081, simulator 8082)
./gradlew :ingest:bootRun       # RTU 보고를 받아 저장, 통신·알람 판정
./gradlew :simulator:bootRun    # 가상 RTU 보고를 Kafka로 보냄(처음엔 13개월치를 채움, api가 스키마를 만든 뒤)
./gradlew check                 # 서식 검사와 테스트(Testcontainers가 컨테이너를 직접 띄움)
./gradlew spotlessApply         # 코드 서식 맞추기
```

접속 값은 로컬 전용 가상 값이며 `backend/.env.example`에 있습니다. 바꾸려면 `.env`로 복사해 고칩니다.

### 서버 배포

백엔드는 서버 한 대에 Docker Compose(`backend/deploy/`)로 띄우고, Caddy가 `api.<도메인>`의 HTTPS를 맡습니다. 화면은 Vercel의 `app.<도메인>`에서 이 API를 씁니다.
main에 백엔드 변경이 push되면 CI가 이미지를 GitHub Container Registry에 올리고, 서버 접속 정보가 등록돼 있으면 서버도 바꿉니다.
공개 데모는 매일 04:00(한국 시간)에 발전소·설비·MLPE 구성·시뮬레이터 설정을 처음 상태로 되돌립니다. 절차는 [배포 문서](docs/deploy.md)에 있습니다.

### 화면을 백엔드에 연결

백엔드 세 서비스를 띄운 뒤, `frontend/.env.development.local`(git 제외)을 만들고 개발 서버를 다시 시작합니다.

```bash
NEXT_PUBLIC_API_MOCKING=disabled
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
```

화면은 `localhost:3000`, API는 `localhost:8080`입니다. API가 이 출처를 CORS로 허용하고(`CORS_ALLOWED_ORIGINS`), 리프레시 토큰 쿠키(SameSite=Lax)는 같은 사이트라 함께 보내집니다. 체험 계정은 가짜 API와 같습니다. 파일을 지우면 다시 가짜 API를 씁니다.

### 가짜 API

개발 서버는 기본으로 가짜 API(MSW)를 씁니다(`frontend/.env.development`). 백엔드 없이 화면만 볼 때 씁니다.
데모 배포본은 Vercel 프로젝트 환경 변수(`NEXT_PUBLIC_API_MOCKING=enabled`)로 운영 빌드에서도 가짜 API를 켭니다. main에 push하면 다시 배포됩니다.
체험 계정(비밀번호 `demo1234`)으로 권한별 화면을 볼 수 있습니다. 로그인 화면의 버튼으로도 입력할 수 있습니다.

| 아이디 | 권한 | 볼 수 있는 범위 |
|---|---|---|
| `admin` | 관리자 | 전체 메뉴, 사업자 전환 |
| `operator` | 운영자 | 담당 발전소. 시스템 관리 제외, 발전소 관리는 읽기 전용 |
| `customer` | 고객 | 본인 발전소의 모니터링, 알람 이력, 발전소 정보, 마이페이지 |

권한별 허용 범위는 [기능 정의서의 권한 표](docs/feature-spec.md#권한)를 따르며, 화면 경로와 가짜 API 요청 모두 테스트로 확인합니다.

실시간 알람을 볼 수 있도록 개발 서버의 가짜 API는 3분마다 데모 알람을 하나씩 만들고 15분 뒤 해제합니다.
간격은 `NEXT_PUBLIC_DEMO_ALARM_INTERVAL_SEC`(초, 0이면 끔)로 바꿉니다. 확인 처리 기록은 브라우저(localStorage)에 남습니다.
관리자는 시스템 관리의 시뮬레이터에서 발전소를 정지하거나 장애·지연·중복 데이터를 주입해 모니터링, 알람, RTU 로그가 바뀌는 것을 볼 수 있습니다.

## 테스트

- 상태 판정, 단위, 소수점, 입력 검사 규칙은 `domain/`의 단위 테스트로 확인합니다.
- 화면은 가짜 API를 그대로 띄운 상태에서 Testing Library로 사용자 동작을 확인합니다.
- push와 PR마다 GitHub Actions에서 린트, 서식, 타입 검사, 테스트, 빌드를 실행합니다. 백엔드는 `backend/**`가 바뀔 때 Gradle 검사와 빌드를 실행하고, main이면 이미지를 올립니다.

## 현재 한계

- 공개 데모 배포본은 서버를 연결하기 전까지 가짜 API를 씁니다([배포 문서](docs/deploy.md)의 Vercel 설정으로 바꿈). 가짜 API의 발전소 편집, 제어, 시뮬레이터 상태는 메모리에만 있어 새로고침하면 처음으로 돌아갑니다.
- 서버는 한 대라 서버가 멈추면 연결된 데모도 멈춥니다. 시뮬레이터는 다시 시작하면 멈춘 사이의 데이터를 채웁니다.
- 계측 주기는 5분 고정입니다.
- 2차 범위(이용률·PR 분석, 보고서, 사용자·알람 기준값·공통 코드 관리, RTU 로그 내보내기)는 아직 없습니다.

## 문서

- [기능 정의서](docs/feature-spec.md)
- [아키텍처](docs/architecture.md)
- [데이터베이스](docs/database.md)
- [구현 계획](docs/plan.md)
- [배포](docs/deploy.md)
- [화면 목업](docs/design/README.md)
