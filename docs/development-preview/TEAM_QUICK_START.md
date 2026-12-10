# Team Quick Start

Use the version-specific private Release and its SHA256SUMS.txt. Review [release limitations](RELEASE_NOTES.md) first. A source ZIP is not a standalone prebuilt application, and an unsigned Agent ZIP is not a signed service installer.

## Endpoint-only Windows users

You need Windows x64, PowerShell7, the supported Microsoft Visual C++ v14 x64 Redistributable (see [runtime prerequisites](RUNTIME_PREREQUISITES.md)), the Agent payload, an authorized Backend origin/scope and separately approved device enrollment. You do not need PostgreSQL or database credentials. Do not expose the owner's loopback server to a LAN. Production service mode needs HTTPS/mTLS and command/policy trust; no fallback is added.

Verify the archive and executable against the Release checksums before extraction/use. Preserve scripts/, config/, deployment/ and docs/. Configure a separate site-config.json from the template, replacing all placeholders. Token/private-key values do not belong in it.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\insideer-eye-agent-0.20.0-beta.5-windows-x64-development-preview.zip
Expand-Archive -LiteralPath .\insideer-eye-agent-0.20.0-beta.5-windows-x64-development-preview.zip -DestinationPath .\agent-preview
Set-Location .\agent-preview
.\insideer-eye-agent.exe --config .\site-config.json validate-config
pwsh -NoProfile -File .\INSTALL-WINDOWS-SERVICE.ps1 -ProjectRoot . -SourceConfigPath .\site-config.json -DisableLegacyMigration -NoStart -WhatIf
```

The native configuration command validates only; the installer WhatIf is non-mutating and does not prove SCM installation. Standard-user Development CLI and production service identity have different DPAPI principals. The prepared pinned-origin enrollment path requires a secured empty private state root first. Use the existing native/private ACL helper and exact owner/reparse/read-back checks before any one-use credential is issued. Never copy another device's identity or partial journal into that root. Secure child-only enrollment input and an independent --expected-origin pin are mandatory; do not pass the token as a visible command argument or replay it after failure.

Native service installation requires a coordinated approval and Administrator. -RequireAuthenticode intentionally rejects this unsigned payload. WiX/signing/PKI and SCM acceptance remain open; do not disable SmartScreen/Defender or silently weaken the production profile. The fixed InsideerEyeAgent service name prevents an unsafe second install on the current owner machine. Employee Companion/session bridge stays disabled pending its native matrix.

## Full-local developers

For the ordinary install/start/stop lifecycle and profile selection, use [Deployment](../DEPLOYMENT.md). This is independent of historical acceptance controllers. Endpoint-only users connect to that shared service; they do not install a separate Backend or PostgreSQL per device.


Download and extract the Backend deployment source. Use Node22.16.0/npm10.9.2/PostgreSQL16.16. Follow the Backend repository's docs/development-preview/DATABASE_SETUP.md for a newly authorized database, separate roles, all48 migrations, protected environment injection, application and scheduler startup, readiness and clean shutdown. The published 47-migration baseline passed same-host provisioning on 2 December 2026. The current 48-migration Behavior Intelligence schema passed an isolated native runtime on 10 December 2026. Neither establishes independent clean-machine or production acceptance.

## Review without installation

The Agent and Backend source archives contain the full committed candidate inventories and locked dependency definitions. Read COMMITTED_RELEASE_PROVENANCE.json to map immutable creation snapshots to committed source. For Agent compilation, the existing source commands are cargo fmt --all -- --check, cargo check --locked --all-targets --all-features, cargo clippy --locked --all-targets --all-features -- -D warnings, and cargo build --release --locked --features native-gui-release. Use the pinned MSVC toolchain and supported dependencies; source identity does not prove a byte-identical independent rebuild.

The kit includes installation guides, compatibility, source, checksums and architecture. No database, endpoint identity, DPAPI ciphertext, signer key or runtime log is included.

## Independent acceptance

[The coordinated checklist](ACCEPTANCE.md) distinguishes current-user/offline tests, same-host SCM acceptance, privileged/second-SID tests and genuinely clean-machine acceptance. No independent host is available yet. Preserve the delivered historical command; do not create or replay an action to fill historical evidence.
