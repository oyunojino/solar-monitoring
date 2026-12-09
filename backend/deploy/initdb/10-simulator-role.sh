#!/bin/bash
# 처음 DB를 만들 때 한 번 실행된다. 시뮬레이터용 읽기 전용 계정: 이후 api(Flyway)가 만드는 표도 읽을 수 있다.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -v pw="$SIMULATOR_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE simulator LOGIN PASSWORD :'pw';
GRANT CONNECT ON DATABASE solar TO simulator;
GRANT USAGE ON SCHEMA public TO simulator;
ALTER DEFAULT PRIVILEGES FOR ROLE solar IN SCHEMA public GRANT SELECT ON TABLES TO simulator;
SQL
