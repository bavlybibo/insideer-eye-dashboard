# A2D5 P1 Disaster Recovery

Date: 2026-10-18  
Topology: disposable single-node reconstruction

## Drill

1. Start the exact candidate and verify readiness, schema head, FORCE RLS, and
   scheduler health.
2. Create a scoped qualification audit event and record actor reference, scope,
   action, reason, result, time, and verification state.
3. Create and verify an AES-256-GCM encrypted backup using qualification-only
   key material and an external evidence destination.
4. Record candidate, image, database, manifest, ciphertext, and key identifier
   hashes without recording the key.
5. Remove disposable containers and database storage only after backup proof.
6. Recreate infrastructure from the exact artifacts, restore to an independent
   database, apply only documented recovery steps, then start scheduler and app.
7. Verify readiness, current migration head, FORCE RLS, critical relationships,
   and the semantic fields of the audit event.

## Failure modes

Wrong decryption key, corrupt ciphertext, missing manifest, hash mismatch, and
unsupported schema state must fail before restored data is accepted. Restore
success is not inferred from row count alone.

## Observations

Record backup duration, restore duration, clean-infrastructure-to-ready time,
scheduler recovery, and controlled Agent reconnect when safely testable. These
are `OBSERVED QUALIFICATION TIMES`, not contractual RTO/RPO promises.

Controlled Agent reconnect is blocked if it would require reconfiguring primary
FOX and no disposable Agent runtime is available. That blocker does not permit a
synthetic reconnect claim.

