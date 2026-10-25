# Control-plane architecture

The production control plane is evidence-first and split by authority. Browser clients use the INSIDEER EYE API; Route Handlers call scoped services; PostgreSQL FORCE RLS is the tenant-isolation boundary; endpoint actions flow through the authenticated Agent control plane; external security data flows through Data Fabric connectors.

```text
Browser
  → authenticated API / RBAC
  → scoped application service
  → PostgreSQL FORCE RLS
  → Agent control plane | Data Fabric | governed remediation provider
```

The web application does not expose a generic remote shell, arbitrary executable launch, hidden AI decision authority, or a generic automation engine. Platform Health is the canonical readiness/operational-evidence workspace.

## Scheduler boundary

`insideer_runtime` is NOBYPASSRLS. `insideer_scheduler` is a routing-only role with bounded SELECT/UPDATE access to minimal schedule indexes; workers re-enter the exact tenant/org/environment scope before reading protected content. `PLATFORM_SCHEDULER_TOKEN` is the canonical scheduler secret.
