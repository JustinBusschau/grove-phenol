# Backup and restore drill

This runbook proves that Phenol backups can be dumped and restored before clinical workflow routes are exposed. It deliberately separates a safe local rehearsal from the managed Neon verification that a human must run with credentials.

## Rules

- Never paste `DATABASE_URL`, `DATABASE_URL_UNPOOLED` or any backup file into chat or commit them.
- Never restore a backup over the live Neon database as part of a routine drill. Restore to a throwaway target and compare fingerprints.
- `scripts/backup.sh` and `scripts/restore.sh` are legacy self-hosted EC2/Docker scripts. They are not used by the managed Neon/Render deployment.
- Render Free has no Shell, so managed backups are taken from outside Render using the direct Neon connection string.

## 1. Local rehearsal (no credentials)

The local drill starts a throwaway PostgreSQL container, seeds synthetic records matching the `PT-...` reference convention, dumps them with `pg_dump -Fc`, restores into a second database with `pg_restore`, and compares row counts plus data fingerprints. The container and temporary files are removed on exit.

```bash
./scripts/backup-restore-drill.sh
```

A successful run ends with:

```text
PASS: dump restored with matching fingerprint (...)
```

This proves the dump/restore mechanics but not access to the managed database.

## 2. Managed Neon backup (human-run)

Run this in a local shell with PostgreSQL client tools installed. Export the URL in that shell only.

```bash
export DATABASE_URL_UNPOOLED='<direct Neon URL supplied by the operator>'
BACKUP_FILE="phenol-$(date -u +%Y%m%dT%H%M%SZ).dump"

pg_dump --format=custom --file="$BACKUP_FILE" "$DATABASE_URL_UNPOOLED"
```

Use the direct (non-pooler) URL for dumps and restores. Store the resulting `.dump` file in an encrypted location with a retention period that has been agreed for clinical records; do not leave it in the repository.

## 3. Managed restore rehearsal (human-run)

Create a throwaway Neon database or local PostgreSQL database, then export its URL as `RESTORE_URL`. Never point this variable at the live production database.

```bash
export RESTORE_URL='<throwaway target URL supplied by the operator>'

pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname="$RESTORE_URL" \
  "$BACKUP_FILE"
```

Run the same fingerprint query against the source and restored databases, then compare the two outputs. It reports counts only and a digest; it does not print patient references or email addresses.

```bash
fingerprint() {
  psql "$1" -At <<'SQL'
SELECT
  (SELECT count(*) FROM users) || '|' ||
  (SELECT count(*) FROM roles) || '|' ||
  (SELECT count(*) FROM medications) || '|' ||
  (SELECT count(*) FROM medication_variants) || '|' ||
  (SELECT count(*) FROM medication_stock_deliveries) || '|' ||
  (SELECT count(*) FROM medication_stock_vials) || '|' ||
  (SELECT count(*) FROM patients) || '|' ||
  (SELECT count(*) FROM process_templates) || '|' ||
  (SELECT count(*) FROM process_step_templates) || '|' ||
  (SELECT count(*) FROM checklist_runs) || '|' ||
  (SELECT count(*) FROM checklist_run_steps) || '|' ||
  (SELECT count(*) FROM checklist_run_vial_selections) || '|' ||
  (SELECT count(*) FROM audit_events);

SELECT md5(string_agg(row_text, ',' ORDER BY row_text))
FROM (
  SELECT 'u:' || id AS row_text FROM users
  UNION ALL SELECT 'r:' || id FROM roles
  UNION ALL SELECT 'm:' || id FROM medications
  UNION ALL SELECT 'mv:' || id || ':' || "medicationId" || ':' || "packSize" || ':' || "isActive"::text FROM medication_variants
  UNION ALL SELECT 'md:' || id || ':' || "medicationId" || ':' || "supplierReference" FROM medication_stock_deliveries
  UNION ALL SELECT 'sv:' || id || ':' || "deliveryId" || ':' || "variantId" || ':' || "lotNumber" || ':' || expiry || ':' || "isAvailable"::text FROM medication_stock_vials
  UNION ALL SELECT 'p:' || id || ':' || reference || ':' || status::text FROM patients
  UNION ALL SELECT 't:' || id || ':' || name || ':' || version::text || ':' || "isActive"::text FROM process_templates
  UNION ALL SELECT 'x:' || id || ':' || "templateId" || ':' || "order"::text FROM process_step_templates
  UNION ALL SELECT 'c:' || id || ':' || "patientId" || ':' || "templateId" || ':' || "templateVersion"::text || ':' || status::text FROM checklist_runs
  UNION ALL SELECT 's:' || id || ':' || "runId" || ':' || "order"::text FROM checklist_run_steps
  UNION ALL SELECT 'vs:' || id || ':' || "runId" || ':' || "vialId" || ':' || "variantId" || ':' || "deliveryId" || ':' || "lotNumber" || ':' || expiry FROM checklist_run_vial_selections
  UNION ALL SELECT 'a:' || id || ':' || action || ':' || "resourceId" FROM audit_events
) AS rows;
SQL
}

SOURCE_FINGERPRINT="$(fingerprint "$DATABASE_URL_UNPOOLED")"
RESTORED_FINGERPRINT="$(fingerprint "$RESTORE_URL")"

[ "$SOURCE_FINGERPRINT" = "$RESTORED_FINGERPRINT" ] && echo 'PASS: managed backup restored to throwaway target'
```

At this stage the patient, process-template and checklist-run tables are expected to be empty in production because those routes are not registered. Matching counts and digests still prove the backup/restore path, but they do not prove workflow data correctness.

## Evidence to record

For each drill, record:

- UTC date and operator.
- Git commit of the repository being verified.
- Source and target environment names, never URLs.
- Source and restored fingerprints.
- Pass or fail, and any remediation.

If a real production restore is ever required, take a fresh pre-restore dump, stop writes, restore to a verified target, and obtain explicit human approval before switching traffic.
