# Published Windows preview acceptance — 2 December 2026

The actual private release kit windows-dev-preview-20261201.2 was downloaded again through authenticated GitHub access. Its SHA-256 is 87f5edfee1e333810203fd788849078a0047fceddc4f57a63ccd42c1f92e7d0d. Archives were extracted into a fresh isolated directory. No development checkout files or existing node_modules were substituted.

| Gate | Actual result |
|---|---|
| Download, package membership and payload checksums | PASS |
| Locked dependency installation | PASS; Node 22.16.0 / npm 10.9.2, 139 packages; fresh public-registry cache and empty npm user/global configuration; zero npm audit findings at installation |
| Canonical fresh PostgreSQL 16.16 bootstrap | PASS; independent new disposable cluster and database; exact create -> 47 migrations -> grant scripts from the downloaded source |
| Native catalog / least privilege | PASS; 47 migration receipts, 115 FORCE-RLS tables, 131 policies, 20 helper definitions, runtime/scheduler/provider-admin flags and grants |
| Scoped denial | PASS; unscoped read 0, authorized three-axis read 1, foreign write SQLSTATE 42501 with no persisted extra row |
| Actual production source build and startup | PASS; npm run build then npm run start -- -H 127.0.0.1 -p 3162; runtime does not receive the database-owner credential |
| Scheduler and health | PASS; separate published scheduler, successful cycle, real HTTP 200 liveness/readiness |
| Dashboard authentication | PASS; dedicated synthetic local Development break-glass operator with mandatory reason and real UI login; no SSO/MFA certification |
| Environment boundary | PASS; actual x-environment-id selector returns 403 for the foreign environment; numeric pre-assertion witness retained |
| Independent database witness | PASS; two real login audits and scoped sessions; zero Agents, enrollments or commands; four explicitly synthetic authorization probes |
| Completion shutdown | PASS; clean PostgreSQL control state, exact-owned app stop, closed listeners, empty job and watchdog ACK; 23.634 seconds, maximum watchdog gap 5.136 seconds, minimum observed C: 7,086,551,040 bytes |
| Windows Agent / SCM / MSI / clean machine | NOT_EXECUTED in this acceptance; unchanged unsigned Agent was not activated |

This is staged same-host evidence. The first full window proved bootstrap/build/start/login but FAILED its harness environment-selector assertion and cleanup. It remains FAIL. The separately approved completion reused the exact 1,510-file build and eight fixture-only protected credentials in a private clone, without repeating initdb, provisioning, migrations or build. That completion passed. It does not rewrite the first failure.

The environment probe originally used an unsupported query parameter; production authentication reads x-environment-id. The cleanup caller originally attempted termination through a query-only observer handle; the corrected existing exact-identity termination API was qualified with a harmless owned child. No Agent/Backend product source, role SQL, migration or binary changed for these harness repairs.

![Actual running published Dashboard, empty endpoint fleet](../assets/fresh-preview-fleet.png)

Actual product UI from the downloaded source. The operator and authorization probes are dedicated synthetic fixtures; no endpoint was enrolled and no native telemetry is represented. The empty fleet correctly reports Not collected. Image SHA-256: e7b6370744d05e53eab9f4ec8cc5db4091fe678da2265b6205c4abee0a5aa431. An earlier overview capture was blank and is excluded; overview rendering is not qualified by that image.

## Reproduce the supported journey

Start with the release kit's TEAM_QUICK_START.md and [Database Setup](DATABASE_SETUP.md). Use your own authorized fresh PostgreSQL instance and independent secrets. Keep bootstrap-owner authority in one-shot setup only; application runtime, scheduler and provider administration use distinct reviewed principals. Execute the existing canonical scripts in create, migrate, grant order. Use [the current README](../../README.md) for exact version-specific archive names and checksums: the immutable source archive's embedded README retains earlier publication-time archive references. Its historical names/hashes must not be applied to revision2 assets.

After protected runtime configuration, use the existing runtime/config checks, npm run build, npm run start and the separate scheduler with all four explicit URLs. Require a successful scheduler cycle and HTTP 200 readiness. The local Development emergency-authentication path requires explicit enablement and an operator reason; it is not a production SSO substitute. No shared/default secret is supplied by this distribution.

## Remaining Windows acceptance

The published Agent is unsigned; no qualified MSI or supplied signing/PKI authority is available. The fixed-name existing LocalSystem service and protected identity were not changed. A service pilot needs a ready signed/production-profile package, approved TLS/mTLS and command trust, exact installation/configuration backup, scoped administrative service operations and rollback/restoration. Never move DPAPI state across security principals. Genuine second-user-SID, service install/start/stop/restart/recovery/upgrade/uninstall, remote TLS connectivity, independent clean-machine and teammate installation remain separate acceptance requirements.

The published dependency applicability review remains in force. Official crate metadata offers patched curve25519-dalek 5.1.0 through ed25519-dalek 3, while the current ed25519-dalek 2.2 dependency requires curve4. This is not a lockfile-only compatible fix. No dependency finding was suppressed and no corrected binary is claimed. A crypto major-version change needs a separate build and signature/trust/runtime regression before distribution. Chrono maintenance remains unresolved.

BACKEND_DURABILITY_NATIVE_POSTGRESQL_QUALIFIED=YES and the prior real durable-result delivery/read-back remain preserved. Historical independent exactly-once external action-effect evidence remains NOT_VERIFIED. WINDOWS_SERVICE_QUALIFIED, WINDOWS_INSTALLER_QUALIFIED, CLEAN_MACHINE_ACCEPTANCE_VERIFIED, WINDOWS_BASELINE_QUALIFIED, INTEGRATION_READY, TEAM_READY and RELEASE_READY remain NO. No historical command or PostgreSQL30-case durability suite was rerun.
