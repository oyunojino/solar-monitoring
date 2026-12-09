# 배포

화면은 Vercel, 백엔드는 리눅스 서버 한 대에 Docker Compose로 둡니다. 화면과 API를 같은 도메인의 하위 주소로 두어, 리프레시 토큰 쿠키(SameSite=Lax, Secure)가 모든 브라우저에서 유지되게 합니다.

```
브라우저 ── https://app.<도메인> ──> Vercel (Next.js)
        └─ https://api.<도메인>/api/* ──> 서버: Caddy(HTTPS) ──> api ─┬─ TimescaleDB
                                                    ingest ─────┼─ Redis
                                                    simulator ──┴─ Kafka
```

- 서버에서 밖으로 여는 포트는 80·443(Caddy)뿐입니다. Caddy는 `/api/*`만 api로 넘기고, 인증서는 Let's Encrypt로 자동 발급·갱신합니다.
- 이미지는 main에 백엔드 변경이 push되면 CI가 검사를 통과한 뒤 `ghcr.io/<owner>/solar-monitoring-{api,ingest,simulator}`에 올립니다(amd64·arm64).
- 운영 파일: `backend/deploy/` (`compose.yaml`, `Caddyfile`, `.env.example`, `initdb/`)
- 도메인, 비밀값은 레포에 넣지 않습니다. 서버의 `.env`, Vercel·GitHub 설정에만 둡니다.

## 1. 준비물

- 리눅스 서버(Ubuntu 24.04 등): 2 vCPU, 메모리 4GB 이상(실측 약 2.5GB 사용), 디스크 20GB 이상
- 방화벽: 22(SSH), 80, 443만 허용
- 도메인 하나. DNS 레코드를 바꿀 수 있어야 합니다.

## 2. DNS

| 이름 | 종류 | 값 |
|---|---|---|
| `api.<도메인>` | A (IPv6면 AAAA) | 서버 공인 IP |
| `app.<도메인>` | CNAME | Vercel이 안내하는 값(5단계) |

인증서 발급 전에 `api.<도메인>`이 서버를 가리켜야 합니다(`dig +short api.<도메인>`으로 확인).

## 3. 서버 설정

```bash
# Docker Engine과 Compose 플러그인 (공식 안내: https://docs.docker.com/engine/install/)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"   # 다시 로그인

git clone https://github.com/<owner>/solar-monitoring.git
cd solar-monitoring/backend/deploy
cp .env.example .env
chmod 600 .env
```

`.env`를 채웁니다. 비밀값은 서버에서 만듭니다.

```bash
openssl rand -base64 32 | tr -d '\n/+='   # DB_PASSWORD, SIMULATOR_DB_PASSWORD 각각
openssl rand -base64 48 | tr -d '\n'      # JWT_SECRET (32바이트 이상)
```

| 항목 | 값 |
|---|---|
| `API_DOMAIN` | `api.<도메인>` |
| `APP_ORIGIN` | `https://app.<도메인>` (CORS 허용 출처) |
| `IMAGE_OWNER` | GitHub 계정 이름(소문자) |
| `IMAGE_TAG` | `latest`. 되돌릴 때는 커밋 SHA |
| `DEMO_RESET_ENABLED` | `true`면 매일 04:00 기준 정보를 시드로 되돌림 |

이미지 패키지가 비공개면 서버에서 `docker login ghcr.io`가 필요합니다. 공개 데모라면 GitHub의 Packages에서 세 패키지를 Public으로 바꾸는 편이 간단합니다.

## 4. 실행

```bash
docker compose up -d
docker compose ps                 # 모두 running, DB·Redis·Kafka·api는 healthy
docker compose logs -f simulator  # 처음엔 13개월치 과거 데이터를 채움(수 분)
curl -s -o /dev/null -w '%{http_code}\n' https://api.<도메인>/api/me   # 401이면 정상(로그인 필요)
```

- 처음 DB를 만들 때 `initdb/`가 시뮬레이터용 읽기 전용 계정을 만들고, api가 Flyway로 스키마와 데모 데이터를 넣습니다.
- 과거 채우기가 끝나면 DB는 약 1~2GB입니다. 계측은 계속 쌓이고, RTU 로그는 90일 뒤 지워집니다.

## 5. Vercel

프로젝트 Settings에서:

1. Environment Variables (Production)
   - `NEXT_PUBLIC_API_MOCKING` = `disabled`
   - `NEXT_PUBLIC_API_BASE_URL` = `https://api.<도메인>`
   - `NEXT_PUBLIC_DEMO_ALARM_INTERVAL_SEC`는 지웁니다(가짜 API 전용).
2. Domains: `app.<도메인>`을 추가하고 안내대로 CNAME을 만듭니다.
3. Deployments에서 최신 배포를 Redeploy합니다. `NEXT_PUBLIC_` 값은 빌드할 때 들어가기 때문입니다.

`https://app.<도메인>`에서 체험 계정(`admin` / `demo1234`)으로 로그인해, 새로고침해도 로그인이 유지되고 실시간 알람이 오는지 확인합니다.

## 6. 자동 배포 (선택)

Secrets가 있으면 CI가 이미지를 올린 뒤 SSH로 서버에서 `git pull`, `docker compose pull`, `up -d`를 실행합니다. 없으면 이 단계를 건너뜁니다.

```bash
# 내 컴퓨터에서: 배포 전용 키
ssh-keygen -t ed25519 -f deploy_key -N '' -C solar-monitoring-deploy
ssh-copy-id -i deploy_key.pub <user>@<서버>
ssh-keyscan -t ed25519 <서버> > known_hosts
```

GitHub 레포 Settings → Secrets and variables → Actions:

| Secret | 값 |
|---|---|
| `DEPLOY_HOST` | 서버 주소 |
| `DEPLOY_USER` | SSH 사용자(docker 그룹) |
| `DEPLOY_SSH_KEY` | `deploy_key` 내용(개인 키) |
| `DEPLOY_KNOWN_HOSTS` | `known_hosts` 내용 |
| `DEPLOY_PATH` | 레포를 받은 경로(기본 `solar-monitoring`, 홈 기준) |

등록한 뒤 내 컴퓨터의 `deploy_key` 파일은 지웁니다.

## 운영

```bash
docker compose logs -f api ingest simulator     # 로그(서비스마다 20MB × 3개 보관)
docker compose pull && docker compose up -d     # 수동 업데이트
IMAGE_TAG=<커밋 SHA> docker compose up -d       # 되돌리기
docker compose exec -T timescaledb pg_dump -U solar -Fc solar > solar.dump   # 백업
```

- **데모 초기화**: 매일 04:00(한국 시간)에 api가 발전소 정보, 설비 연결, MLPE 구성, 시뮬레이터 설정, 관리자의 사업자 선택을 시드로 되돌리고, 체험자가 등록한 발전소·설비와 그 기록을 지웁니다. 시드 발전소의 계측·알람·제어 이력은 남습니다.
- **재시작**: 시뮬레이터는 다시 시작하면 마지막 저장 구간 다음부터 이어서 채웁니다. 서버가 멈춘 사이의 데이터도 채워집니다.
- **전체 초기화**: `docker compose down -v`는 DB까지 지웁니다. 다시 올리면 처음부터 채웁니다.
