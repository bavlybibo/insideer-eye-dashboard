# INSIDEER EYE — Phase 0B Reliability Closure

This document describes **source implementation state**, not production qualification.

## Invariants implemented in source

- Stored telemetry remains distinct from fully processed telemetry.
- A scheduler-visible routing index contains only scope/event recovery metadata; customer event content remains behind FORCE RLS.
- Recovery work is independently claimable even if an Agent never redelivers the event.
- Historical telemetry backfill is operational, bounded and resumable rather than part of one unbounded migration transaction.
- Event-batch v1.1 adds per-event accepted/duplicate/retryable/permanent outcomes while retaining aggregate fields for compatibility.
- A well-formed but unsupported telemetry schema version is retry-safe; it is not permanently quarantined merely because the control plane is older.
- Permanent poison events require a durable local quarantine receipt before the Agent advances the contiguous queue acknowledgement boundary.
- Remediation inventory is evidence only when observed after the relevant execution/verification boundary, matches the exact target state and has no unresolved reboot requirement.
- Graph and Google continuation cursors are consumed on subsequent poll calls; connector last-success advances only after the final page.

## Compatibility

| Pair | Behavior |
|---|---|
| Old Dashboard ↔ old Agent | Existing aggregate event-batch behavior. |
| New Dashboard ↔ old Agent | New response fields are additive. An old Agent remains fail-safe on aggregate rejection, but cannot bypass a permanent poison record without the new Agent logic. |
| New Dashboard ↔ new Agent | Per-event outcomes support durable quarantine and contiguous-prefix acknowledgement. |
| Old Dashboard ↔ new Agent | Empty `outcomes` falls back to aggregate semantics; any aggregate rejection blocks acknowledgement. |

## Evidence boundary

The source/unit/static gates do **not** prove:

- PostgreSQL production-role behavior;
- exact TypeScript/Next production build without a generated trusted lockfile;
- Rust compilation;
- native Windows queue crash behavior;
- MSI/update/rollback;
- exact Dashboard ↔ native Agent E2E;
- browser/accessibility operation;
- backup/restore or scale envelope.

Those remain explicit Phase 0B qualification gates.
