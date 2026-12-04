# solar-monitoring

태양광 발전소의 실시간 상태와 발전량을 확인하고 설비를 관리하는 웹 서비스입니다.
개인 포트폴리오 프로젝트이며, 모든 발전소·사업자·계측 데이터는 가상입니다.

## 주요 기능

- 통합 대시보드, 실시간 모니터링, 기간별 발전량 분석
- MLPE(모듈 단위) 모니터링과 구성 편집
- 인버터 제어, IV 스캔, 기동·정지 (시뮬레이터 대상)
- 알람·제어 이력, 설비 포인트, RTU 통신 이력
- 관리자·운영자·고객 권한 분리, 다크/화이트 모드, 반응형 화면

## 기술 구성

| 영역 | 기술 |
|---|---|
| 프론트엔드 | Next.js, TypeScript, Tailwind CSS |
| 백엔드 | Java 21, Spring Boot, JPA |
| DB | PostgreSQL + TimescaleDB |
| 캐시 | Redis |
| 메시징 | Kafka 또는 RabbitMQ (미정) |
| 시뮬레이터 | Python 또는 Java (미정) |

## 디렉터리

```
frontend/    웹 화면
backend/     API, 수집 서비스
simulator/   가상 발전 설비
docs/        기능 정의서, 아키텍처
```

## 진행 상황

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
- [ ] 12. 발전소·설비 관리, MLPE 편집
- [ ] 13. 마이페이지, 시뮬레이터 화면
- [ ] 14. 반응형·테마·권한 점검

## 실행

Node 26, Yarn 4(레포에 포함)가 필요합니다.

```bash
cd frontend
yarn install
yarn dev        # http://localhost:3000
yarn lint && yarn format:check && yarn typecheck && yarn test && yarn build
```

백엔드 연결 전까지 개발 서버는 가짜 API(MSW)를 씁니다(`frontend/.env.development`).
체험 계정(비밀번호 `demo1234`)으로 권한별 화면을 볼 수 있습니다. 로그인 화면의 버튼으로도 입력할 수 있습니다.

| 아이디 | 권한 | 볼 수 있는 범위 |
|---|---|---|
| `admin` | 관리자 | 전체 메뉴, 사업자 전환 |
| `operator` | 운영자 | 관리 메뉴 제외 |
| `customer` | 고객 | 모니터링, 이력, 마이페이지 |

실시간 알람을 볼 수 있도록 개발 서버의 가짜 API는 3분마다 데모 알람을 하나씩 만들고 15분 뒤 해제합니다.
간격은 `NEXT_PUBLIC_DEMO_ALARM_INTERVAL_SEC`(초, 0이면 끔)로 바꿉니다. 확인 처리 기록은 브라우저(localStorage)에 남습니다.

## 문서

- [기능 정의서](docs/feature-spec.md)
- [아키텍처](docs/architecture.md)
- [구현 계획](docs/plan.md)
- [화면 목업](docs/design/README.md)
