# A2D5 P1 Disaster Recovery

Date: 2026-10-19
Topology: disposable single-node reconstruction

## Executed drill

The qualification project created an AES-256-GCM encrypted PostgreSQL archive,
destroyed only its isolated containers and volume, recreated infrastructure,
verified the archive in an independent database, then promoted the restored
database under a two-person authorization record. The rollback database was
retained. Dashboard and scheduler returned to truthful readiness.

Observed evidence:

- Ciphertext SHA-256:
  `441384169f9dcce9f3c89f13c4ffdcb11bc37bc318477c7728e35bb4ccae0833`.
- Restore promotion: 25.51 seconds.
- Independent restore: 47 migrations ending at
  `047_a2d4_p1_file_policy_v1.sql`, critical counts `0|0|0|0|1`, and scoped RLS
  `111/111/111`.
- Database outage recovery after PostgreSQL returned: 2 seconds.
- Clean-infrastructure-to-ready timing was not retained from the aborted first
  harness attempt and is therefore `NOT_RECORDED`, not estimated.

These are `OBSERVED QUALIFICATION TIMES`, not RTO/RPO or SLA/SLO promises.

## Durability and rejection

The restored qualification audit record preserved actor identity reference,
tenant scope, action, reason, result, timestamp, and verification state. Wrong
key, corrupt authenticated ciphertext, missing manifest, and hash mismatch were
all rejected before data acceptance. Unsupported-schema handling is enforced by
the 47-file schema authority check but was not destructively exercised against
the promoted database.

Controlled Agent reconnect remains `BLOCKED_SAFE_RUNTIME_REQUIRED`: no
disposable Agent runtime was available and primary FOX was not repointed.

