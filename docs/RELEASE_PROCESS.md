# Release Process

A2D5 P0 produces a qualified development checkpoint only. It does not produce
a production release and does not modify historical A2D4 tags or `main`.

## Candidate prerequisites

1. Exact Agent and Dashboard source identities are recorded and clean.
2. Source, unit, type, quality, build, container, migration, role/RLS,
   production-like deployment, backup, independent restore, and secret scans
   pass for the same candidate.
3. Operator-owned TLS, OIDC/SCIM, secrets, signing, storage, monitoring, and
   database controls are separately qualified for the target environment.
4. Release artifacts are immutable and traceable to source and toolchain.

## P1 gates not satisfied by P0

A2D5 P1 requires explicit authorization. It must cover exact candidate SBOM,
dependency/license/vulnerability review, image digest and provenance, trusted
signing where available, Dashboard and Agent rollback, mixed-version behavior,
capacity/soak, failure injection, and disaster recovery. No P0 result may be
used to skip these gates.

Promotion requires an explicit decision after all candidate and external
controls pass. `PRODUCTION-CANDIDATE QUALIFIED` still means not deployed.
