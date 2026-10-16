#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
cleanup_container=""
cleanup() { if [[ -n "$cleanup_container" ]] && command -v docker >/dev/null 2>&1; then docker rm -f "$cleanup_container" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT

if [[ -n "${TEST_DATABASE_RUNTIME_URL:-}" && -n "${TEST_DATABASE_SCHEDULER_URL:-}" && -n "${TEST_DATABASE_PROVIDER_ADMIN_URL:-}" ]]; then
  echo "Using caller-provided PostgreSQL qualification URLs."
  exec bash scripts/qualification/run-postgres-failure-injection.sh
fi

if ! command -v docker >/dev/null 2>&1; then
  cat >&2 <<'MSG'
BLOCKED: provide TEST_DATABASE_RUNTIME_URL, TEST_DATABASE_SCHEDULER_URL, and TEST_DATABASE_PROVIDER_ADMIN_URL for an existing migrated PostgreSQL qualification environment, or install Docker to use the ephemeral path. SQLite/fake URLs are not accepted.
MSG
  exit 2
fi

NAME="${INSIDEER_TEST_POSTGRES_CONTAINER:-insideer-eye-qualification-postgres}"
PORT="${INSIDEER_TEST_POSTGRES_PORT:-55432}"
PASSWORD="${INSIDEER_TEST_POSTGRES_PASSWORD:-insideer_qualification_only}"
DB="insideer_eye_test"
cleanup_container="$NAME"
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD="$PASSWORD" -p "$PORT:5432" postgres:17-alpine >/dev/null
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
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
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/runtime-role-grants.sql
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/scheduler-role-grants.sql
docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d "$DB" < database/provider-admin-role-grants.sql
bash scripts/qualification/run-postgres-failure-injection.sh
