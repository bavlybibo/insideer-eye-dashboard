# Engineering status and source lineage

The published preview is `windows-dev-preview-20261201.2`. Evidence applies to its documented source/artifact inputs, not automatically to every branch or later edit. No existing release asset is replaced by this documentation revision.

| Area | Evidence and limit |
| :--- | :--- |
| Backend unit qualification | Historical 341/341 on its exact candidate; current reviewed preview CI is linked below. |
| Native PostgreSQL command results | 30/30 native atomicity, concurrency, RLS, scope and denial cases passed. |
| Agent durable journal | Scoped native-offline storage, trust and recovery qualification passed. |
| Real Windows recovery | Persisted result survived termination; same identity recovered it, Backend committed, lost response caused a natural retry, genuine ACK completed delivery. |
| Completion read-back | One terminal result, one completion event/audit, Dashboard completed/version 6, foreign environment 403, credential authority preserved. |
| Downloaded distribution | Fresh same-host PostgreSQL bootstrap, 47 migrations, roles/grants/RLS, production startup, scheduler, readiness and authenticated UI passed. |
| Independent action effects | Historical exactly-once attribution NOT_VERIFIED. Do not re-execute the historical command to fill this gap. |
| Windows Service / installer / clean machine | Not qualified. Unsigned ZIP; no signed MSI acceptance. |
| Remote deployment and simultaneous Linux integration | Not qualified. No inference from loopback or a container test. |

[Agent CI](https://github.com/bavlybibo/insideer-eye-agent/actions/runs/46864054005) observed 212 passed and 4 ignored. [Backend CI](https://github.com/bavlybibo/insideer-eye-dashboard/actions/runs/46859893406) passed four jobs. These links identify specific reviewed-preview commits, not the status of default main. [Published acceptance](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/PUBLISHED_ACCEPTANCE.md) retains original failures separately from later independent successful witnesses.

## Immutable inputs

- Agent release commit: [000fe6c](https://github.com/bavlybibo/insideer-eye-agent/commit/000fe6c0c39b985d7d6d4736e457d87d553bdec0), packaging tree `096c66affa695456c53a389baea1b5fed07c34e2`.
- Compiled Agent source tree: `1408be34571111c601f9d4320fab50da88fd62ea`.
- Agent executable SHA-256: `1ca6358c8e44e72597e4963e6b7c7a92880b6be9846652b16ae931a2d0740fcd` (unsigned).
- Backend release commit: [6122142](https://github.com/bavlybibo/insideer-eye-dashboard/commit/6122142fd80e896c01ae026cd41891b3c13fc83f), tree `a24d8271c9550549d0ecfd8c675876adcfae6c73`.
- Complete kit SHA-256: `87f5edfee1e333810203fd788849078a0047fceddc4f57a63ccd42c1f92e7d0d`.

## Historical engineering references

[Legacy-main integration PR #3](https://github.com/bavlybibo/insideer-eye-dashboard/pull/3) retains its failed CI and divergent-base history. The default branch is not silently replaced by preview source.

The complete previous landing page is preserved at [3dac6c7](https://github.com/bavlybibo/insideer-eye-dashboard/blob/3dac6c77667d191fa9dd289200d7f844d796abbe/README.md). [Preview source review PR #2](https://github.com/bavlybibo/insideer-eye-dashboard/pull/2) retains its actual non-main base.

## Open readiness decisions

Backend native durability, result recovery/durable delivery and completion read-back are verified within the above scopes. Full end-to-end action-effect qualification, Windows Service, installer, independent clean-machine, team operational and production release readiness remain NO. Private preview publication is a distribution event, not production certification.

The Cargo advisory remains open at the dependency-version level; [its release-specific applicability review](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/DEPENDENCY_AUDIT_REVIEW.md) does not claim a patched dependency.
