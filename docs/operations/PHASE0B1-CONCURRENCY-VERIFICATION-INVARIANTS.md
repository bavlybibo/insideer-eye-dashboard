# Phase 0B.1 — Concurrency & Verification Invariants

## Canonical telemetry ownership

`telemetry_processing_state` is the truth authority. `telemetry_processing_recovery_index` is only a routing/lease aid for discovering work.

A processing attempt acquires an atomic canonical claim that sets `state='processing'`, a unique `processing_token`, a lease expiry, and increments the attempt count. Eligible source states are `pending`, `retryable_failure`, `legacy_unknown`, or an expired/legacy processing claim. `processed` and `permanent_rejection` are terminal and are not claimable by ordinary processing paths.

Both autonomous recovery and Agent duplicate/redelivery enter the same canonical claim path. Failure to obtain ownership means no second downstream attempt begins.

Success or retryable-failure finalization is conditional on both `state='processing'` and the current `processing_token`. A stale owner that has lost/relinquished ownership cannot finalize or regress canonical truth. If a finalization updates zero rows, the repository rereads canonical truth rather than overwriting it.

The lease enables crash recovery; it is not permission for the previous owner to finalize after a newer owner has reclaimed the event. PostgreSQL concurrency tests must prove this behavior under real concurrent sessions before external qualification.

## Remediation verification

Independent remediation success requires two independent facts:

1. execution-complete evidence for the latest relevant attempt; and
2. a fresh qualifying endpoint observation strictly after that execution boundary.

`requested_at` is not an execution boundary and cannot be used as a success fallback. Targets that have not crossed an execution-complete state are not eligible for independent verification. A newer unfinished retry blocks reuse of an older attempt's completion time.

For the currently implemented software/version verification path, success additionally requires exact target identity/version and no unresolved reboot requirement. Missing execution evidence yields `execution_evidence_required`; stale evidence yields `fresh_observation_required`.

## Event-batch response protocol

Per-event `outcomes` are vNext semantics and require explicit response `schemaVersion = 1.1`. Missing or unknown schema versions with outcomes fail closed. Aggregate accepted/duplicate/retryable/rejected counters must reconcile with the dispositions before queue ACK planning. Missing, duplicated, unmapped, ambiguous, or contradictory outcomes produce no unsafe ACK.

Legacy aggregate-only responses remain supported only through explicitly understood fail-safe semantics. A legacy rejection never authorizes unsafe acknowledgement.

## Evidence boundary

These source-level invariants are not PostgreSQL concurrency proof, Rust native proof, or Windows endpoint proof. Those remain Phase 0C qualification gates.
