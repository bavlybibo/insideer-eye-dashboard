# Backup And Restore

## Authority and ownership

`BACKUP-DATABASE.ps1` creates a PostgreSQL custom-format archive, verifies that
the archive is readable, encrypts it with AES-256-GCM, and emits a manifest and
SHA-256 sidecars. `BACKUP_DATA_KEY_BASE64` must be injected at runtime and must
never be committed or stored beside backups. Production uses an external KMS or
secret manager; `environment-dev` is restricted to loopback qualification.

The operator owns backup scheduling, off-host/immutable delivery, access
control, key escrow, retention, monitoring, and recovery objectives. A local
receipt proves only that the application observed the operation.

## Backup procedure

1. Confirm Dashboard readiness, schema head, available storage, key authority,
   retention, and immutable destination.
2. Run `BACKUP-DATABASE.ps1` against the intended Compose project.
3. Preserve the `.dump.enc`, `.sha256`, and `.manifest.json` files together.
4. Transfer to operator-controlled immutable storage and verify its receipt.
5. Run an independent restore test before treating the backup as recoverable.

## Restore test

Run `TEST-RESTORE-DATABASE.ps1 -BackupPath <encrypted-backup>`. The test creates
a separate database and never promotes it. It fails unless ciphertext and
manifest identity match, authenticated decryption succeeds, schema head and
migration count match, critical row counts match the source, scoped tables have
FORCE RLS and policies, and selected relationships have no orphans. The test
records a restore receipt only after every check passes.

## Recovery rules

- Restore into a new database first; never overwrite the active database as a
  diagnostic step.
- Keep application traffic stopped until roles/grants, schema head, RLS,
  readiness, authentication, scheduler, audit, and Agent reconnect are verified.
- Promotion requires an approved change/incident record and explicit operator
  authorization. Test mode is not authorization to promote.
- A lost encryption key makes the backup unrecoverable. Test key recovery on a
  separate schedule and keep key custody separate from backup custody.
- Record observed backup and restore durations. No RPO or RTO is claimed by P0.
