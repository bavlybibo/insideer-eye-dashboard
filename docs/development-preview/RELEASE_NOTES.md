## Revision 2 — fail-closed bootstrap verification

Hosted CI identified that the earlier removal of duplicated setup SQL also removed role/scheduler privilege read-back checks. The canonical bootstrap now verifies all three native role contracts and scheduler table/routing privileges before COMMIT; any mismatch or malformed observation rolls back. Audit checks follow the delegated canonical implementation instead of requiring duplicate inline SQL. Grant SQL, migrations, RLS and command-result production contracts are unchanged.

24 focused bootstrap tests and the complete source-quality chain pass. Thirteen adverse-readback cases fail against the original implementation. These use a recording SQL transport, not native database execution. Fresh native provisioning acceptance remains NOT_EXECUTED. Revision1 is preserved but superseded for fresh bootstrap.

# Development Preview release notes

2026-12-01 — windows-dev-preview-20261201.1

## Delivered engineering changes

- Agent durable signed-command intent/result journal with bounded recovery and replay protection; qualified source preserved without rebuilding the executable.
- Backend atomic terminal/result/audit persistence and truthful scoped telemetry/environment projection.
- Fresh bootstrap provisions provider-admin alongside runtime and scheduler, applies the reviewed six-statement provider grant contract, and keeps owner authority out of runtime. New orchestration has offline tests; fresh native provisioning acceptance remains pending.
- Package hierarchy retains operational helper paths. Installer validates package/configuration/ownership before installed mutation. Uninstaller removes only verified owned SCM/payloads and preserves protected state by default. Unsupported CurrentUser→LocalSystem identity copying is rejected.
- Enrollment helper preserves secure child input, explicit expected-origin binding and bounded capture. No new enrollment was performed for delivery.
- Completed command timelines and metadata wrapping corrected. Packaged A9 helper PowerShell syntax corrected.

## Evidence and limits

Historical scoped results: Backend341 unit tests, native PostgreSQL30/30, Agent native-offline journal/security selections, real authenticated heartbeat/telemetry/policy, delivered result recovery, lost-response retry, genuine ACK, one terminal event/audit and Dashboard completion. Historical independent exactly-once action effects remain NOT_VERIFIED.

Installation candidate:28 affected Dashboard tests,27 installation checks,89 archive checks,9 safe native cases,3 synthetic component browser viewports, typecheck/lint/build. Source/lock/compile inputs and artifact hashes are verified; clean-machine byte-for-byte rebuild is not. New documentation does not broaden any earlier runtime qualification.

WINDOWS_SERVICE_QUALIFIED=NO; WINDOWS_INSTALLER_QUALIFIED=NO; CLEAN_MACHINE_ACCEPTANCE_VERIFIED=NO; END_TO_END_COMMAND_DURABILITY_QUALIFIED=NO; WINDOWS_BASELINE_QUALIFIED=NO; INTEGRATION_READY=NO; TEAM_READY=NO; RELEASE_READY=NO. The native database durability and scoped delivered-result qualifications remain YES.

Signing certificate/PKI authority, WiX tooling, native SCM/upgrade/uninstall, genuine second-user/privileged owner/session/ETW coverage, fresh provisioning, remote TLS/mTLS deployment and independent team acceptance remain open. No unsigned ZIP is advertised as a signed MSI. Employee Companion is integrated source, not a separate qualified installer; managed session bridge stays disabled.

No retained database, endpoint identity, DPAPI ciphertext, personal telemetry, signing key, browser profile or private runtime capture is included. No Linux or AI integration is activated. Read the actual hosted CI status; a pending or failed check is not a PASS.
