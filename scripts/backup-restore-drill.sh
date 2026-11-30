#!/usr/bin/env bash

# Safe local backup/restore rehearsal using a throwaway PostgreSQL container.
# No Phenol credentials, .env files or production data are used.

set -euo pipefail

POSTGRES_IMAGE="${POSTGRES_IMAGE:-postgres:15-alpine}"
CONTAINER_NAME="phenol-backup-restore-drill-$$"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/phenol-drill.XXXXXX")"

cleanup() {
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is required for this drill" >&2
  exit 1
fi

docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

echo "[drill] Starting throwaway PostgreSQL container..."
docker run --detach \
  --name "$CONTAINER_NAME" \
  -e POSTGRES_DB=phenol_drill \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=drill-only-password \
  "$POSTGRES_IMAGE" >/dev/null

echo "[drill] Waiting for PostgreSQL..."
ready=0
for attempt in {1..60}; do
  if docker exec "$CONTAINER_NAME" pg_isready -U postgres -d phenol_drill >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done

if [ "$ready" -ne 1 ]; then
  echo "ERROR: PostgreSQL did not become ready" >&2
  exit 1
fi

echo "[drill] Seeding synthetic records..."
docker exec -i "$CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U postgres -d phenol_drill >/dev/null <<'SQL'
CREATE TABLE drill_records (
  id SERIAL PRIMARY KEY,
  label TEXT NOT NULL,
  patient_ref TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE drill_audit_events (
  id SERIAL PRIMARY KEY,
  record_id INTEGER NOT NULL REFERENCES drill_records(id),
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO drill_records (label, patient_ref)
SELECT
  'record-' || i,
  'PT-' || lpad(i::text, 6, '0')
FROM generate_series(1, 250) AS i;

INSERT INTO drill_audit_events (record_id, action)
SELECT id, 'created'
FROM drill_records;
SQL

fingerprint() {
  local database="$1"

  docker exec "$CONTAINER_NAME" psql -At -U postgres -d "$database" -c \
    "SELECT
      (SELECT count(*) FROM drill_records) || '|' ||
      (SELECT count(*) FROM drill_audit_events) || '|' ||
      md5((SELECT string_agg(label || ':' || patient_ref, ',' ORDER BY id) FROM drill_records)) || '|' ||
      md5((SELECT string_agg(action || ':' || record_id, ',' ORDER BY id) FROM drill_audit_events));"
}

SOURCE_FINGERPRINT="$(fingerprint phenol_drill)"

echo "[drill] Creating custom-format dump..."
docker exec "$CONTAINER_NAME" pg_dump -U postgres -Fc -d phenol_drill -f /tmp/phenol-drill.dump
docker cp "$CONTAINER_NAME:/tmp/phenol-drill.dump" "$WORK_DIR/database.dump" >/dev/null

echo "[drill] Creating throwaway restore target..."
docker exec "$CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U postgres -c \
  'CREATE DATABASE phenol_restored;' >/dev/null

echo "[drill] Restoring dump..."
docker exec -i "$CONTAINER_NAME" pg_restore \
  -U postgres \
  -d phenol_restored \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges < "$WORK_DIR/database.dump"

RESTORED_FINGERPRINT="$(fingerprint phenol_restored)"

if [ "$SOURCE_FINGERPRINT" != "$RESTORED_FINGERPRINT" ]; then
  echo "ERROR: restored data does not match the source" >&2
  echo "  source:   $SOURCE_FINGERPRINT" >&2
  echo "  restored: $RESTORED_FINGERPRINT" >&2
  exit 1
fi

echo "PASS: dump restored with matching fingerprint ($RESTORED_FINGERPRINT)"
