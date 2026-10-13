# PostgreSQL Qualification — Closure Pass 5

## Current result

**BLOCKED — no PostgreSQL/Docker/Podman/psql runtime is available in the current environment.**

No SQLite or fake SQL substitute is accepted as proof of PostgreSQL lease semantics.

## One-command qualification

Use the repository qualification scripts to start/connect an isolated PostgreSQL environment, apply the actual migrations and roles, set the test runtime URL, execute the failure-injection suite, and tear down safely.

The suite must prove invariants for:

- competing claims / exclusive ownership;
- owner-and-token-bound renewal;
- worker crash → database-time expiry → reclaim;
- stale-owner completion rejection;
- duplicate completion idempotency;
- poison-work isolation;
- tenant isolation;
- database disconnect/reconnect recovery;
- application wall-clock skew of +15 minutes and -15 minutes without changing distributed ownership truth.

A scenario does not pass merely because a method returns without throwing. The assertion must prove the invariant in persisted PostgreSQL state.
