# A2D5 P1 Release And Rollback

Date: 2026-10-19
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

## Executed Dashboard drill

The isolated `insideer-eye-a2d5-p1` project deployed the candidate on loopback
port 3113. The previous accepted image was retained by immutable image ID. The
operator switched to that prior image, required truthful readiness, checked the
47-migration schema head and `111/111/111` scoped RLS coverage, then restored the
candidate image and repeated readiness. Prior-image readiness took 5.64 seconds;
candidate recovery took 5.79 seconds. The primary Dashboard runtime and FOX were
not changed.

No new database migration is introduced by A2D5 P1. Relative to accepted P0,
this candidate is `IMAGE_ONLY_ROLLBACK_COMPATIBLE`. General down migrations
remain unsupported. A future schema change must be classified as
`FORWARD_REPAIR_REQUIRED`, `DATABASE_RESTORE_REQUIRED`, or
`COMPATIBILITY_WINDOW_REQUIRED` before promotion.

The documented release and rollback sequence was executable on disposable
infrastructure. It identified both image IDs, preserved configuration, made the
database decision explicit, and required readiness after each switch. Final
commit, tree, manifest, image, and SBOM hashes are generated after the local
qualification commit and reported from ignored evidence.

## Agent installer and updater

Static gates confirm fail-closed manifest, hash, Authenticode, publisher,
channel, anti-downgrade, interrupted-update, health, and rollback paths. No
organization-trusted signing credential is available. Destructive fresh
install, repair, same-line upgrade, reboot persistence, and rollback execution
remain `BLOCKED_SAFE_HOST_REQUIRED` because no disposable Windows host is
available. The primary FOX control path was not altered.

