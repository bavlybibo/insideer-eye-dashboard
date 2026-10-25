# A2D5 P1.2 Closure

Date: 2026-10-19
State: PARTIAL

## Scope

No product feature, provider, sensor, response command, IAM-C.1 work, migration,
or file-provenance behavior was added. This closure reconciles exact Agent
identity and closes the remaining non-Windows rollback, backup, audit,
formatting, and supply-chain gates.

## Agent identity

Track B is mandatory. The only changed path from
`d910af2494f95ae70186ee3926bdf9c73a32ed53` to
`f5ded3743f7fc077df9254288d4dbf845cdb2467` is `Cargo.lock`, but the resolved
graph changes four package identities:

| Package | Old | New | Windows production graph |
| --- | --- | --- | --- |
| chacha20 | 0.10.1 | 0.10.2 | No |
| quinn-proto | 0.11.16 | 0.11.18 | No |
| rustls | 0.23.43 | 0.23.46 | Yes, through reqwest/hyper-rustls |
| rustls-webpki | 0.103.13 | 0.103.15 | Yes, through rustls |

The original d910af lock has nine RustSec findings and one yanked-package
warning. The exact f5ded lock has zero findings and zero warnings. A fresh
locked release build and repository-supported unsigned development package were
created and verified. Package SHA-256 is
`d9218056baa3199cacc306a971db6547225feed74a4935036601f4454fd1604c`;
binary SHA-256 is
`8f32e13a55c020b369ccbd64476e26df67488387d859ad0ced2cae91f981ee05`.
The artifact is not Authenticode-signed.

## Dashboard rollback and database truth

The exact final P1 image
`sha256:cc81d80051b7fd1ddbfbae171ab57187eb0de2fedf2d5c4a09d1cfc47cece42e`
was switched to the exact preserved P0 image
`sha256:3fc1d4c3bb90ed46ab01ea8dbbba6d70b3dbbcfcd0d9899b61dc3119ffa473bd`
and back. At every stage the console reached READY, the scheduler completed a
fresh cycle, schema head remained `047_a2d4_p1_file_policy_v1.sql` with 47
migrations, scoped RLS remained 111/111/111, the auth session boundary returned
200, and an unauthenticated protected Agent read returned 401.

P1 introduced no migration after P0. The proven classification is
`P1_SCHEMA_DELTA = NONE` and `IMAGE_ONLY_ROLLBACK_COMPATIBLE`.

## Backup and audit durability

Copies of the valid encrypted qualification artifact rejected wrong AES key,
wrong key identifier, modified ciphertext, truncated ciphertext, missing
manifest, and manifest/hash mismatch before any restore receipt or test database
was accepted. The valid artifact SHA-256 remained
`bcbbf34e8eccb0c98723f937525850d1887b50e88d05033e8df9d046cfb8ac74`.

Two independent restores each produced 339 security-audit rows and the same
bounded seven-row semantic digest. Actor, tenant/organization/environment scope,
action, outcome, timestamp, and correlation linkage were preserved. The sampled
synthetic `agent.command.completed` records do not carry a separate reason, so
reason is not applicable for that sample rather than inferred.

## Capacity and formatting

The accepted capacity remains frozen: 100 synthetic clients qualified; 250 is
the first unstable stage; 500 and 1,000 were not attempted. The 1,800-second
soak completed 42,948 requests with zero failures, zero retries, zero backlog,
and 13-16 database connections.

Exact P0 formatting is 722 inherited findings across 1,105 files. Exact P1 is
722 across 1,107 files. The two added formatter-scope files are clean and the
changed-file subset remains at the same two inherited findings. Therefore
`P1_FORMAT_DELTA = 0`. The earlier 724 statement is superseded because it is not
reproducible against the exact P0 tag and pinned Biome binary.

## Remaining blockers

No safe disposable Windows host is available. VMware Workstation is installed,
but no usable registered VM/backend is available; Hyper-V, Windows Sandbox,
VirtualBox, and a secondary Windows/SSH host are unavailable. Fresh native
168/168, installer, repair, reboot, uninstall/reinstall, updater rollback,
beta.3/current mixed-version, and native outage/reconnect gates remain
`BLOCKED_SAFE_HOST_REQUIRED`.

Trusted signing credentials, hosted attestation, real DNS/TLS, production IdP
and SCIM authority, external secrets/KMS, immutable off-host backup, external
monitoring, and legal/distribution review remain external deployment gates.

`A2D5_P1: PARTIAL`

`A2D5: PARTIAL`

`SOFTWARE_PRODUCTION_CANDIDATE_QUALIFIED: NO`

`SIGNED_PRODUCTION_DISTRIBUTION_READY: NO`

`PRODUCTION_DEPLOYMENT_AUTHORIZED: NO`

`READY_FOR_FINAL_A2D5_CHECKPOINT: NO`

`READY_FOR_IAM-C.1: NO`
