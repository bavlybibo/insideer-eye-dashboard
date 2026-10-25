# Database Tenancy Classification — 0.63

## Classification rule

`platform_table_classification` is rebuilt from the live schema during migration 020 so the classification cannot silently drift from the actual table columns.

| Scope | Required row columns | Isolation strategy |
|---|---|---|
| Global | none | deployment-global restricted metadata |
| Tenant | `tenant_id` | FORCE RLS by tenant |
| Organization | `tenant_id`, `organization_id` | FORCE RLS by tenant + organization |
| Environment | `tenant_id`, `organization_id`, `environment_id` | FORCE RLS through the canonical environment scope |

The current schema is predominantly environment-scoped. Existing deployment-global tables include pre-auth rate/registration state, public vulnerability-provider caches, backup/restore receipts, schema migration history and the classification inventory itself.

## Runtime rule

`insideer_runtime` is the only normal application database principal and must remain `NOSUPERUSER / NOBYPASSRLS`. Explicit `WHERE tenant_id=...` filters remain useful query predicates, but they are not considered an isolation boundary. The RLS transaction scope is the isolation boundary.

## Cross-scope routing exception

The routing-only `insideer_scheduler` role is the single intentional `BYPASSRLS` exception. It has privileges only on payload-minimal schedule/queue indexes. Those indexes contain scope IDs, state, time and lease metadata; they do not contain detection queries, remediation payloads, connector secrets/configuration or audit/telemetry content.

## Bootstrap exception

Before the platform knows the full Agent/service-account scope, exact opaque identity lookups are allowed through dedicated RLS settings (`app.agent_*`, `app.service_account_key_id`). These policies authorize one exact credential/enrollment/agent identity and do not open tenant-wide visibility.

## Verification invariant

Enterprise closure is not considered live until the runtime verifier proves:

1. migration 020 is present;
2. the number of classified base tables matches the live base-table count;
3. every tenant/org/environment-scoped table has both RLS and FORCE RLS enabled;
4. every scoped table has at least one policy;
5. `insideer_runtime` is not superuser and cannot bypass RLS;
6. `insideer_scheduler` is not superuser and has only SELECT/UPDATE on the four routing indexes and no table privileges outside them.
