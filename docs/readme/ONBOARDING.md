# Choose your installation path

| You need | Start here |
| :--- | :--- |
| An endpoint connected to an authorized team service | [Windows installation](https://github.com/bavlybibo/insideer-eye-agent/blob/1dc8ecef3aca8bd30b0eee01d0e6a95f32a652b1/docs/operations/TEAM-WINDOWS-INSTALLATION.md); no local PostgreSQL or database credential. |
| A full local development environment | [Database setup](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md) and [Team quick start](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/TEAM_QUICK_START.md). |
| Source review only | Download the source archive or check out the immutable tag; see [Contributing](../../CONTRIBUTING.md). |
| Independent acceptance | [Acceptance checklist](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/ACCEPTANCE.md); same-host evidence is not clean-machine evidence. |

## Prerequisites and sequence

The reviewed Backend baseline is Node 22.16.0, npm 10.9.2 and PostgreSQL 16.16. Windows endpoint prerequisites and approved MSVC runtime handling are in [Runtime prerequisites](https://github.com/bavlybibo/insideer-eye-agent/blob/1dc8ecef3aca8bd30b0eee01d0e6a95f32a652b1/docs/development-preview/RUNTIME_PREREQUISITES.md). Source archives extract under `source/`; the Agent executable ZIP has its executable and helpers at the package root. Verify release checksums before extraction.

1. Provision a new authorized database through the canonical create → 47 ordered migrations → grant sequence. Keep setup authority out of application processes.
2. Configure separate runtime, scheduler and provider-admin credentials; use the reviewed environment examples, not an existing developer's secrets.
3. Configure operator authentication and command signing trust. Placeholders are not shared default credentials.
4. Start the Backend, then its separate scheduler; require readiness 200 before enrolling an authorized dedicated endpoint.
5. Enroll through the existing authorized process. Never copy retained database files, another endpoint identity or DPAPI ciphertext.
6. Use the documented owned shutdown. [Backup / restore](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/BACKUP_RESTORE.md) and [operations](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/OPERATIONS_RUNBOOK.md) cover database lifecycle.

## Troubleshooting without weakening boundaries

| Symptom | Check |
| :--- | :--- |
| Private asset 404 | Sign in with an account already authorized for the repository. |
| Package checksum mismatch | Stop; compare the exact asset name and checksum file. Do not use partial downloads. |
| Module or native dependency missing | Confirm the pinned toolchain and run `npm ci` from the tagged source directory. Do not substitute files from another checkout. |
| Configuration rejected | Follow the named error; replace placeholders through protected site configuration. Never put server secrets in `NEXT_PUBLIC_*`. |
| Database permission or RLS denial | Verify the selected role, migrations, grants and authenticated transaction scope; never run the app as bootstrap owner or superuser. |
| Readiness not 200 | Inspect dependency and scheduler diagnostics. A live HTTP listener alone is not readiness. |
| Agent TLS, trust or credential denial | Check authorized origin, trust roots, scope, expiry and revocation. Do not disable validation or automatically renew authority. |
| Service installation blocked | The unsigned development ZIP does not satisfy production signing/PKI requirements. Service acceptance remains separate. |
| Pending or indeterminate command | Preserve journal, nonce history and diagnostics. Do not clear state or replay an irreversible action. |

Remote deployment requires an independently reviewed TLS, identity and ingress design. The loopback development acceptance does not authorize or qualify LAN/internet exposure. Linux source is under review; no new signed Linux distribution or simultaneous integration is asserted here.
