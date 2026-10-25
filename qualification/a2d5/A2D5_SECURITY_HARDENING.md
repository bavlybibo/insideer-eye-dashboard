# A2D5 P0 Security Hardening

Date: 2026-10-18
State: PASS FOR P0 SOURCE AND ISOLATED DEPLOYMENT

## Configuration And Secrets

- Production rejects HTTP origins, insecure cookies, missing auth authority,
  development/qualification switches, unsupported providers, owner credentials
  in the web runtime, and unknown dangerous product configuration.
- Migration and runtime environments are separate. The database owner URL is
  used only by one-shot jobs.
- Runtime, scheduler, session, OIDC, SCIM, proxy, backup, and Agent signing
  secrets have explicit external owners and lifecycle guidance.
- Generated qualification environments, backups, database volumes, and key
  material are ignored and absent from tracked source.

## Trust Boundaries

- Staging/production browser origins require HTTPS and secure cookies.
- Staging/production PostgreSQL requires `verify-full`, including CA and
  hostname validation.
- Trusted-proxy and Agent mTLS contracts remain fail-closed and unchanged.
- No hardware-bound TLS or HA claim is made.

## Runtime And Data

- Dashboard runs as non-root with dropped capabilities, no-new-privileges, PID
  limits, graceful-stop bounds, and a truthful readiness healthcheck.
- Scheduler uses only the bounded BYPASSRLS routing role; unexpected table
  privileges were zero.
- Runtime is NOSUPERUSER/NOBYPASSRLS. All 111 scoped tables were FORCE-RLS and
  policy-backed before and after restore.
- Logs are timestamped, structured where operationally critical, bounded, and
  passed through the existing redaction contract.
- Current privacy boundaries remain unchanged: no keystrokes, clipboard
  content, message contents, password collection, or continuous screenshots.

## External Gates

Real production certificates, IdP, KMS/vault, immutable backup storage,
monitoring destination, and trusted signing credentials were not available and
were not invented. Exact-candidate supply-chain findings, signing, rollback,
capacity, failure injection, and disaster recovery are P1, not P0.
