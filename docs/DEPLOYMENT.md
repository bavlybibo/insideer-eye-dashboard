# Deploy and operate INSIDEER EYE

One control plane serves Windows and Linux endpoints: a Backend/Dashboard, PostgreSQL and one scheduler. Agents need an authorized origin and a separate enrolled device identity; they do not need database credentials. Behavior inference is an optional local worker, not a prerequisite for endpoint monitoring.

## Choose an operating profile

| Purpose | Existing configuration | Boundary |
| --- | --- | --- |
| Development | `INSIDEER_ENVIRONMENT=development`, matching `NEXT_PUBLIC_APP_ENV` | Explicit local operator authority; literal loopback HTTP permitted. Remote endpoints require an approved secure transport. |
| Evaluation | Dedicated `qualification` environment with `NODE_ENV=production` | Controlled fixtures separated from native/customer data; authentication, RLS and evidence attribution remain enforced. The technical enum remains `qualification` for compatibility. |
| Staging / Production | `staging` / `production`, matching public environment, `NODE_ENV=production` | HTTPS, secure cookies, validated database TLS, governed identity and deployment-specific external controls. See [Production deployment](PRODUCTION_DEPLOYMENT.md). |

Profile selection does not establish readiness or give an endpoint additional capabilities. Do not use another environment's credentials, database or Agent identity. Keep `.env`, runtime/migration environment files, model runtime paths and signing secrets private.

## Existing packaged Compose lifecycle

Prerequisites: Docker Desktop with Linux containers and the source version's locked dependencies/build inputs. Review the configuration prompts and supply dedicated secrets through the existing setup workflow. Installation/provisioning needs the environment owner's authority.

```powershell
# Initial configuration/build, or resume an incomplete setup:
.\START-INSIDEER-EYE.ps1 -NoOpen

# Subsequent ordinary startup; PostgreSQL volume is preserved:
.\START-LIVE.ps1 -NoOpen

# Inspect application/dependency health:
.\CHECK-LIVE.ps1

# Stop the Compose services without deleting data:
.\STOP-LIVE.ps1
```

These existing scripts operate Docker Compose, not a separately installed native PostgreSQL instance. The Compose application port is published on loopback by default. They do not enroll endpoints, configure public ingress or install Windows services. Do not use `RESET-LIVE.ps1` as a stop command: resetting storage is a separate destructive operation.

## Existing native developer lifecycle

Use Node22.16.0/npm10.9.2 and the reviewed PostgreSQL16.16 development baseline. Follow [Database setup](development-preview/DATABASE_SETUP.md) for the canonical owner/role/migration/grant sequence and protected environment injection. The current source has48 ordered migrations. The web runtime receives only the restricted runtime/provider authorities, never the owner URL; the scheduler has its dedicated runtime authority/token.

```powershell
npm ci --ignore-scripts
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

Use the version-matched prebuilt application when supplied rather than rebuilding unchanged source. In a second owned terminal, inject the scheduler's protected configuration, set its internal endpoint URLs as documented in Database setup, and run `node runtime/scheduled-hunt-runner.mjs`. Require `/api/health/ready` HTTP200 and a completed scheduler cycle before admitting endpoints. `live` proves process liveness only.

To stop native development, interrupt the owned scheduler/application terminals and wait for exit. Stop only the PostgreSQL instance owned by that installation using `pg_ctl -D <owned-data-directory> -m fast -w stop`. Verify its clean state and closed listeners. Compose stop commands do not manage native processes.

## Connect endpoints and enable behavior analysis

Use the component-specific [Windows installation guide](development-preview/TEAM_QUICK_START.md) and [Linux repository](https://github.com/bavlybibo/insideer-eye-linux-agent). Each device enrolls independently into the same authorized tenant/organization/environment. Capabilities and sensor reports determine available operations; OS names alone never grant command authority. Windows development CLI, production service and Linux non-root/systemd deployment have different privilege requirements.

The shared Development runtime has demonstrated simultaneous authenticated Windows and Linux endpoints, independent persisted native telemetry, acknowledged policies and one completed signed diagnostic snapshot per endpoint. Same-identity reconnection has also been observed. These results apply to the loopback/SSH Development configuration below, not Production Windows Service or remote HTTPS deployment. The retained controlled model results remain in a separate environment; incomplete native user-day coverage is not eligible for a model score.

Behavior preparation/inference remain opt-in. Configure the existing CPU inference environment, canonical model directory and reviewed flags following [Behavior Intelligence](development-preview/BEHAVIOR_INTELLIGENCE.md). Use version-matched documentation rather than copying private runtime configuration. Complete actor bindings and independent daily provider coverage are required for native user-day preparation; missing collection is never treated as zero activity. Retained controlled inputs remain explicitly labeled. Scores do not trigger automatic response.

## Update, recover and diagnose

Back up the database/configuration before an authorized upgrade; use an immutable version-matched application image or package. Keep migration authority outside runtime processes. Preserve Agent identities and durable journals. A failed migration needs its ledger and an authorized recovery decision; never silently downgrade schema or delete the volume. Use [Operations](OPERATIONS_RUNBOOK.md), [Backup/restore](BACKUP_RESTORE.md) and [security configuration](SECURITY_CONFIGURATION.md). Share sanitized diagnostics, not environment files, credentials, raw customer activity or private keys.

The bundled topology is single-node. Container restart policy and ordinary process managers provide service lifecycle; no historical acceptance controller is required for continuous product operation. Production and HA acceptance remain deployment-specific gates.

## Isolated Linux development channel

An existing Linux VM may reach a host-loopback development Backend through standard OpenSSH remote forwarding. The Backend remains on host `127.0.0.1`; the Agent connects to guest `127.0.0.1:3162`. The cross-machine transport is authenticated and encrypted SSH. This is the Agents' explicit loopback Development configuration, not production HTTPS/mTLS or remote-ingress acceptance.

`deployment/development/linux-loopback-channel.ps1` uses the existing SSH agent, a public identity selector and an independently verified single-host ED25519 pin. It opens only the requested reverse loopback listener, requests no shell/TTY, forwards no authentication agent, and never reconnects automatically. `-ValidateOnly` checks public inputs without opening a network connection. Starting it does not start a VM, application or Agent.

A separately authorized guest administrator must restrict the dedicated channel identity to remote forwarding, the exact `PermitListen 127.0.0.1:3162` endpoint, `GatewayPorts no`, `PermitOpen none`, no agent/X11/Unix-socket forwarding and no interactive command access. Preserve the maintenance identity's existing restrictions. Verify effective `sshd -T -C` output and actual loopback listener before enrolling any endpoint. The isolated integration VM must retain its host-only interface and no NAT/default route; do not modify a personal VM or host firewall for convenience.

Use the existing canonical Linux installer with a fresh private prefix and explicit `--allow-loopback-http` only for this loopback transport. Verify its deterministic installed artifact against the published hash. Create a separate authenticated device identity for each operating system. Windows uses its own secured Development CLI state and the host loopback origin. No identity, journal or credentials are copied between devices. Stop the Linux process normally, close the SSH channel and verify the loopback listener disappears; preserve endpoint state for approved reconnection.

Channel activation, guest SSH configuration, enrollment and endpoint execution require the environment owner's runtime authority. See the [OpenSSH client](https://man.openbsd.org/ssh) and [server restrictions](https://man.openbsd.org/sshd_config). These controls enable transport; they do not establish simultaneous runtime or complete behavioral coverage.

Use the same loopback port at both ends of the SSH channel: the enrollment and policy origin stays `http://127.0.0.1:3162` for Windows, Linux and Backend. A tunnel must not silently rewrite a signed server authority.


## Native Windows product lifecycle

The native installation now has one Start/Status/Stop entrypoint, using the existing production Next.js server, scheduler and PostgreSQL tools. It does not enroll endpoints, create a database, apply migrations or manage Windows services/VMs. Those retain their separate operator authority.

Use PowerShell 7.4+, the locked Node toolchain and an existing compatible production build. Copy [native-product.example.json](../scripts/native-product.example.json) to an operator-controlled configuration and replace every example path and the cluster system identifier. Keep one private environment directory containing the existing `.env.local` format, based on `.env.example`. The launcher uses Next.js `@next/env`; no parallel configuration language or default credentials are introduced. Private configuration must be readable only by its Windows owner, SYSTEM and Administrators. Avoid a second `.env` authority in the application directory when using an external configuration directory.

```powershell
pwsh -NoProfile -File .\scripts\native-product.ps1 -Action Start -ConfigPath D:\InsideerEye\native-product.json -ValidateOnly
pwsh -NoProfile -File .\scripts\native-product.ps1 -Action Start -ConfigPath D:\InsideerEye\native-product.json
pwsh -NoProfile -File .\scripts\native-product.ps1 -Action Status -ConfigPath D:\InsideerEye\native-product.json
pwsh -NoProfile -File .\scripts\native-product.ps1 -Action Stop -ConfigPath D:\InsideerEye\native-product.json
```

Run as the same standard Windows account. The application and PostgreSQL bind to loopback; signing/enrollment authority and authentication remain explicit configuration. The scheduler starts before readiness is evaluated. There is no automatic restart/retry or fixed presentation lifetime. Private runtime logs and an exact PID/creation-time/executable ledger are kept in the configured runtime directory. Stop refuses changed process identities or a different startup configuration, stops the owned application processes and verifies clean PostgreSQL shutdown. It does not claim a graceful Windows signal to Next.js. Endpoint identities, database data and unrelated processes are preserved. Stop the endpoints through their own supported lifecycle before stopping their shared control plane when a complete platform shutdown is required.

### Interrupted operation and delivery

Check `Status` first. A running installation needs all three recorded processes, the owned loopback listener and a successful readiness response. If the host lost power and Status reports `interrupted`, verify the configured cluster and that no instance is running. Use the same Start command with `-RecoverDatabase` to permit PostgreSQL's own recovery. Never remove a PID file or replace an endpoint identity to resolve a stale status.

Open **Agents → Pending delivery** for the queue reported at the last heartbeat. The endpoint detail page shows that device's most recent evidence. A healthy heartbeat alone cannot establish uninterrupted collection. Inspect Sensors and the daily coverage reasons in Behavior Intelligence before interpreting a missing score. A retained experiment never establishes daily coverage.

### Optional online indexes

After migration 049, an authorized database owner can apply [telemetry-online-indexes.sql](../database/telemetry-online-indexes.sql) to a busy installation. Use a protected PostgreSQL service profile and run from the repository root in autocommit mode.

```sh
psql -X -v ON_ERROR_STOP=1 -d "service=insideer_owner" -f database/telemetry-online-indexes.sql
```

The indexes support scoped arrival order and the latest attributed observation per actor. Concurrent builds need space for the index and temporary sort files. Verify both indexes are valid in `pg_index` before relying on them. If a build is interrupted, have the database owner inspect the invalid index before retrying. Keep owner credentials out of the web and scheduler environments.

Development/evaluation operation does not establish Production Windows Service, signed installer or clean-machine qualification. Production ingress and managed service deployment remain separate supported deployment work.


### Endpoint identity and ordinary reconnects

Use distinct directory operator IDs **and tenant-wide usernames** when separating native endpoint operation from a controlled evaluation environment. IAM username/email uniqueness is tenant-wide; RLS remains environment-scoped. Never reuse a fixture operator identity in a second environment or alter IAM constraints to make that work.

Create each Windows Development state directory with the supported owner-only ACL before enrollment. Keep that directory, configuration, device identity and journal across normal restarts. Start the enrolled executable with `--config <path> run --no-open`; do not re-enroll merely to reconnect. This is a CurrentUser Development CLI, separate from the installed LocalSystem service.

For persistent Linux development, use the published Agent's ordinary systemd unit with the existing non-root service account, installed artifact, virtual environment and private state paths. Use `systemctl start`, `stop` and `restart` on that unit. A transient `systemd-run` unit can be unloaded after stop and is not a persistent installation. Do not copy identities between accounts or devices. The SSH development transport must be established before checking connectivity; a disconnected management channel is not a reason to create a new identity.

Telemetry delivery, provider health and behavioral completeness are different measurements. Fresh authenticated partial procfs observations can be delivered successfully while the fleet still reports provider limitations. Neither recent delivery nor an active provider establishes a complete user-day, an attributed file operation, or AI eligibility. Native inference requires the model's exact supported user-level events, verified actor bindings and complete collection intervals; unavailable observations remain unavailable.

Optional `buildDirectory` selects a local Next.js output such as `.next-live`; it defaults to `.next`. Set the same `NEXT_DIST_DIR` during the standard Next.js build. This allows building a necessary correction while the current application remains online. Change the running installation's build only through a controlled Backend reload; keep PostgreSQL, scheduler and endpoint state when they are unaffected.


### Interrupted host recovery

After an unclean host/process stop, PostgreSQL performs its own normal WAL recovery. `Start -RecoverDatabase` is an explicit operator choice, bound to the same private configuration, expected PostgreSQL system identifier and previous owner/process ledger. It refuses occupied listeners, live/reused processes and unrelated PID files. It never deletes WAL/PID files, changes roles, repairs a filesystem or reprovisions a database. Ordinary `Start` still requires a clean stopped cluster. Back up data using the existing PostgreSQL backup guidance; forced process termination is not a normal shutdown workflow.

Readiness uses the existing bounded liveness/health deadline. A single short HTTP timeout is retried within that deadline; the overall deadline, child-process exit and authentication/configuration errors still fail startup. Normal operation has no acceptance-window timer. A suspended host interrupts endpoint connectivity; clients retain identity/journal state and reconnect when the shared control plane and transport return.

### Current Windows Development CLI shutdown limitation

A governed `restart_agent` action has delivered its completion and drained the core cleanly, but the old Development CLI process remained alive afterward. Do not treat that as a verified full process exit. Before an operator removes that residual process, verify the original PID, creation time and executable, a clean `stopped` lifecycle record and an empty verified queue. Never apply this fallback to an active or unidentified process. Windows Service lifecycle qualification remains separate.

### Telemetry freshness and idle endpoints

A current heartbeat proves connectivity; it does not prove recent event delivery or complete collection. The current fleet projection labels retained event evidence outside its freshness window as delayed, even when the endpoint is idle and its queue is empty. Inspect event age, queue depth and provider health separately before diagnosing a transport failure. Linux procfs reconciliation can miss short-lived activity; unknown loss counters do not establish zero loss.
