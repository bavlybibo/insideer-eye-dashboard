# PostgreSQL Qualification

Docker-backed PostgreSQL qualification is available on the A2D5 development
host. The current schema authority is `database/schema-head.json`; migration
application is transactional per file and globally serialized with a
PostgreSQL advisory lock.

The A2D5 P0 database gate uses a disposable single-node PostgreSQL deployment
to prove clean migration, split owner/runtime/scheduler credentials, runtime
`NOSUPERUSER` and `NOBYPASSRLS`, scheduler routing-only access, FORCE RLS,
current migration readiness, encrypted backup, authenticated independent
restore, critical row-count parity, relationship integrity, and application
readiness after restore.

This does not establish high availability, point-in-time recovery, managed
database compatibility, or disaster-recovery timing. Those are deployment-
specific or A2D5 P1 qualification gates.
