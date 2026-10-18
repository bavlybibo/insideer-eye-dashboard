# A2D5 P0 Backup And Restore Qualification

Date: 2026-10-18
State: PASS

## Backup

- Source: isolated A2D5 P0 PostgreSQL database.
- Format: PostgreSQL custom archive, validated with `pg_restore --list`.
- Protection: AES-256-GCM with externally injected disposable qualification key.
- Ciphertext SHA-256:
  `a2b47f0a1cc29fd028887c9a1ae6da19269da471b8c9990df7fdb67d4b04e9ee`.
- Sidecars: authenticated manifest and SHA-256 record.
- Plaintext archive: removed after encryption.
- Backup receipt: recorded only after archive validation and encryption.

The local artifact is ignored qualification output. It is not a production
backup and is not committed.

## Independent Restore

The encrypted artifact was authenticated and restored to
`insideer_eye_restore_test_20261018200527`, separate from the source database.

| Check | Result |
| --- | --- |
| Ciphertext/manifest identity | PASS |
| Authenticated decryption | PASS |
| Schema head | migration 047 PASS |
| Migration count | 47 PASS |
| Critical table counts | exact parity (`0|0|0|0|0` in fresh deployment) |
| Selected relationship integrity | 0 orphans |
| Scoped RLS | 111/111 FORCE RLS; 111/111 policies |
| Restore receipt | recorded after all checks |

## Application Startup After Restore

The same immutable runtime image and a separate scheduler were started against
the restored database on loopback port `3126`. The console ran as non-root,
became container-healthy, and returned `ready`; the scheduler emitted structured
start/completed-cycle records and a restore-specific heartbeat. The disposable
containers, environment file, and restore database were then removed.

No live Agent was repointed because doing so would disturb the accepted FOX
qualification state. Agent reconnect and broader host/database-loss drills are
P1 disaster-recovery work.
