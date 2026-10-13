#!/usr/bin/env bash
set -euo pipefail

NAME="${INSIDEER_TEST_POSTGRES_CONTAINER:-insideer-eye-qualification-postgres}"
PORT="${INSIDEER_TEST_POSTGRES_PORT:-55432}"
PASSWORD="${INSIDEER_TEST_POSTGRES_PASSWORD:-insideer_qualification_only}"
DB="insideer_eye_test"

command -v docker >/dev/null 2>&1 || { echo "BLOCKED: docker is required for the ephemeral PostgreSQL qualification environment." >&2; exit 2; }

if docker ps -a --format '{{.Names}}' | grep -Fxq "$NAME"; then docker rm -f "$NAME" >/dev/null; fi
docker run -d --name "$NAME" -e POSTGRES_PASSWORD="$PASSWORD" -p "$PORT:5432" postgres:17-alpine >/dev/null
for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$NAME" pg_isready -U postgres >/dev/null

docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres <<SQL
create role insideer login password '${PASSWORD}' nosuperuser;
create role insideer_runtime login password '${PASSWORD}' nosuperuser nobypassrls;
create role insideer_scheduler login password '${PASSWORD}' nosuperuser bypassrls;
create role insideer_provider_admin login password '${PASSWORD}' nosuperuser nobypassrls;
create database ${DB} owner insideer;
SQL

export DATABASE_URL="postgres://insideer:${PASSWORD}@127.0.0.1:${PORT}/${DB}"
export TEST_DATABASE_RUNTIME_URL="postgres://insideer_runtime:${PASSWORD}@127.0.0.1:${PORT}/${DB}"
export TEST_DATABASE_SCHEDULER_URL="postgres://insideer_scheduler:${PASSWORD}@127.0.0.1:${PORT}/${DB}"
export TEST_DATABASE_PROVIDER_ADMIN_URL="postgres://insideer_provider_admin:${PASSWORD}@127.0.0.1:${PORT}/${DB}"

npm run db:migrate
# Grants are intentionally applied after all migrations so later tables cannot escape role policy.
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/runtime-role-grants.sql
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/scheduler-role-grants.sql
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/provider-admin-role-grants.sql

cat <<VARS
PostgreSQL qualification environment ready.
Run in this shell:
  export TEST_DATABASE_RUNTIME_URL='$TEST_DATABASE_RUNTIME_URL'
  export TEST_DATABASE_SCHEDULER_URL='$TEST_DATABASE_SCHEDULER_URL'
  export TEST_DATABASE_PROVIDER_ADMIN_URL='$TEST_DATABASE_PROVIDER_ADMIN_URL'
  npm run test:qualification:postgres
VARS
