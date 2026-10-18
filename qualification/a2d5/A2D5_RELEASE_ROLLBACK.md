# A2D5 P1 Release And Rollback

Date: 2026-10-18  
Topology: disposable single-node qualification only

## Release channels

| Channel | Purpose | Promotion authority |
| --- | --- | --- |
| Development | Unqualified source iteration | Local development owner |
| Qualification | Exact candidate under bounded tests | Qualification operator |
| Candidate | Immutable artifacts that passed required gates | Release owner after evidence review |
| Production | Signed, approved distribution | External production change authority |

Agent rings remain explicit and capability-aware. No automatic global rollout
is introduced. An older Agent must never receive controls it does not advertise.

## Dashboard release drill

1. Resolve the exact commit, tree, source-manifest hash, lock hash, image digest,
   migration head, SBOM hashes, and environment authority.
2. Run secret and generated-artifact gates before building.
3. Deploy the immutable candidate image to disposable infrastructure.
4. Apply migrations with the dedicated owner role and verify readiness, FORCE
   RLS, auth authority, scheduler freshness, and critical reads.
5. Preserve the prior accepted image digest and database decision before any
   traffic switch.

No new database migration is introduced by A2D5 P1. Relative to the accepted P0
schema this candidate is `IMAGE_ONLY_ROLLBACK_COMPATIBLE`. General down
migrations remain unsupported. A future schema change must be classified as
`FORWARD_REPAIR_REQUIRED`, `DATABASE_RESTORE_REQUIRED`, or
`COMPATIBILITY_WINDOW_REQUIRED` before promotion.

## Rollback drill

1. Confirm candidate and prior image digests; reject mutable tags as authority.
2. Keep the accepted runtime and migration configuration unchanged.
3. Switch to the previous accepted compatible image and require true readiness.
4. Verify schema head, FORCE RLS, auth configuration, critical read paths, and
   audit access.
5. Restore the candidate image and repeat readiness and workflow checks.

Measured digests and timings belong to ignored qualification evidence. This
procedure does not authorize production deployment or database rollback.

## Agent installer and updater

Signing, hash, publisher, channel, downgrade, interrupted-update, and rollback
checks are fail-closed in the existing Agent tooling. Destructive fresh install,
repair, upgrade, reboot, and rollback execution is
`BLOCKED_SAFE_HOST_REQUIRED` unless a disposable Windows qualification host is
available. The primary FOX control path must not be altered.

