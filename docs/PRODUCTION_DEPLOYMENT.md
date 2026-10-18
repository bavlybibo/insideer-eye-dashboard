# Production Deployment

## Supported P0 topology

A2D5 P0 supports a production-candidate single-node application topology: one
Dashboard runtime, one scheduler runtime, one migration job, and PostgreSQL.
TLS termination, DNS, secrets, identity, database durability, monitoring, and
immutable backup storage are operator-owned external controls. The bundled
Compose file is a loopback qualification topology, not production
infrastructure. HA is unsupported until a deployment-specific topology is
qualified.

## Environment authority

Every strict runtime declares exactly one `INSIDEER_ENVIRONMENT` value:
`development`, `qualification`, `staging`, or `production`.
`NEXT_PUBLIC_APP_ENV` must match it. Development-only and qualification-only
variables are rejected outside their allowed profiles, and unknown
product-scoped variables fail closed.

Staging and production require:

- `NODE_ENV=production`, HTTPS origins, secure cookies, and trusted ingress;
- `DATABASE_SSL=verify-full`, separate runtime and scheduler principals, and a
  one-shot owner credential used only by the migrator;
- OIDC tenant authority or explicitly provisioned, governed break-glass access;
- externally injected secrets and backup key material;
- `DATABASE_RLS_MODE=enforced-all` and `PERSISTENCE_MODE=postgres`.

## Deployment order

1. Provision PostgreSQL, TLS ingress, DNS, identity, secret, monitoring, and
   backup authorities.
2. Populate separate migration and runtime environment boundaries from the
   examples. Never mount the migration environment into Dashboard or scheduler.
3. Run `node scripts/check-production-config.mjs --migration` and then the
   one-shot migrator. Concurrent migrators serialize on the database advisory
   lock.
4. Run `node scripts/check-production-config.mjs --production` for every
   runtime identity.
5. Start Dashboard and scheduler from the same immutable candidate image.
6. Admit traffic only when `/api/health/live` succeeds and
   `/api/health/ready` reports `ready`.
7. Verify the schema head, role boundaries, FORCE RLS, scheduler heartbeat,
   recovery backlog, authentication authority, logs, metrics, and backup path.

`degraded` and `unhealthy` readiness are not traffic-ready. A degraded result
requires operator investigation; an unhealthy result blocks admission.

## Change and rollback boundary

Database down-migrations are not generally supported. Before a schema change,
take and independently test an encrypted backup. Recovery is forward repair or
authorized database restore. Exact release rollback, mixed-version support,
and disaster recovery are A2D5 P1 gates; P0 must not be promoted as a release.
