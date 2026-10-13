# INSIDEER EYE RC15 Fleet Qualification Lab

## Purpose

This lab qualifies the RC15 Agent ↔ Dashboard control plane under controlled fleet load and fault injection. It is deliberately split into proof classes so application/DB scale evidence cannot be mistaken for production mTLS ingress evidence.

### Required phases

1. **Behavioral correctness cohort — 50 to 100 clients**
   - heartbeat receipt binding to Contract Authority 1.3;
   - support-delta-v2 correlation;
   - disconnect/reconnect with bounded jitter;
   - safe `run_connection_test` command storm;
   - retained delta loss followed by mandatory `expired_cursor` snapshot rebase;
   - staged update-ring convergence.
2. **Virtual scale — at least 1,000 clients**
   - same real HTTP control-plane paths;
   - application/database saturation behavior, p50/p95/p99 latency and retry rate;
   - no disabled production rate guard.
3. **Control-plane restart drill**
   - healthy authenticated preflight;
   - a real observed outage;
   - healthy authenticated recovery. A restart that is too fast to observe is `INCONCLUSIVE`, never PASS.
4. **Certificate application-identity rotation**
   - old and new identity accepted inside bounded grace;
   - old identity rejected after grace;
   - new identity remains accepted.
   - This proves the app-layer trusted-ingress identity lifecycle only. It does **not** prove TLS termination, CA verification, certificate handshake capacity, or load-balancer behavior.

## Safety boundary

The harness refuses to run unless all three scope IDs start with `fleet_lab_`, `FLEET_LAB_DATABASE_URL` is explicitly supplied, and `FLEET_LAB_NON_PROD_CONFIRM=FLEET-LAB-ONLY` is set. Use a disposable database/schema and an isolated Dashboard deployment. Never point the harness at production.

The load generator does not add a Fleet-Lab HTTP endpoint and does not disable Agent auth/rate guards. Distinct virtual source addresses are accepted only through the existing trusted-proxy boundary. The raw bearer fixture file `fleet-secrets.json` is excluded from the evidence manifest and should be deleted with `cleanup` after qualification.

## Lab Dashboard configuration — scale phases

Run an isolated Dashboard instance with a migrated disposable PostgreSQL database and:

```powershell
$env:FLEET_LAB_DATABASE_URL = "postgres://...DISPOSABLE-LAB-DB..."
$env:FLEET_LAB_NON_PROD_CONFIRM = "FLEET-LAB-ONLY"
$env:FLEET_LAB_PROXY_SECRET = "<random-32+-character-secret>"

$env:TRUST_PROXY = "true"
$env:TRUST_PROXY_NETWORK_BOUNDARY = "enforced"
$env:TRUST_PROXY_SHARED_SECRET = $env:FLEET_LAB_PROXY_SECRET
$env:AGENT_AUTH_MODE = "legacy-bearer"
```

`legacy-bearer` in this phase is a qualification transport for application/DB fan-out only. It is not evidence for the production authentication posture.

## Run the 50–100 + 1k phases

From the Agent repository on Windows:

```powershell
.\scripts\qualification\fleet-lab\RUN-FLEET-LAB.ps1 `
  -DashboardRepo "C:\lab\insideer-eye-dashboard-pass11-fleet-lab-ready" `
  -CorrectnessClients 100 `
  -ScaleClients 1000 `
  -BaseUrl "http://127.0.0.1:3000"
```

Or directly from the Dashboard repository:

```powershell
npm run fleet:lab:audit
node .\tools\qualification\fleet-lab\fleet-lab.mjs seed --run-id <RUN_ID> --count 1000
node .\tools\qualification\fleet-lab\fleet-lab.mjs run --run-id <RUN_ID> --clients 100 --phase correctness-100 --duration-seconds 180 --auth-mode legacy-bearer
node .\tools\qualification\fleet-lab\fleet-lab.mjs run --run-id <RUN_ID> --clients 1000 --phase virtual-1k --duration-seconds 300 --auth-mode legacy-bearer
```

The generator retries only retryable failures (HTTP 429/5xx or network error), with bounded exponential backoff and jitter. It does not hammer immediate retries.

## Fault semantics

### Disconnect / reconnect

A percentage of clients stops all requests, then rejoins with up to 5 seconds randomized jitter. PASS requires the configured percentage of targeted clients to produce a healthy heartbeat after their reconnect eligibility time.

### Command storm

The harness inserts only the allowlisted `run_connection_test` command into the disposable qualification database. It uses deterministic idempotency keys. PASS compares completed command results against the commands actually inserted; rerunning the same Run ID cannot inflate the expected count.

### Delta cursor loss

For selected agents the harness first causes a canonical Support mutation, verifies the durable high-watermark, deletes only retained `agent_support_changes` pointers, and sends a cursor lower than that durable head. PASS requires those same targeted clients, **after the fault time**, to receive `snapshot_required` with `resetReason=expired_cursor` and complete an authoritative snapshot rebase. Initial bootstrap snapshots do not satisfy this gate.

### Update rings

Desired ring assignments remain Dashboard desired state. The simulated deployment-owned endpoint configuration starts at `stable` and converges in stages: canary, then pilot, then broad, then stable. PASS is verified from the latest persisted heartbeat for every selected agent against `agent_update_ring_assignments`; changing a local load-generator variable is insufficient.

## Optional real/native Agent cohort

For a mixed lab, enroll real Windows Agent instances into the same isolated `fleet_lab_*` scope and put their Agent IDs in a JSON array, for example `real-agents.json`. The observer does not generate traffic on their behalf; it verifies that genuine persisted heartbeats advance during the observation window:

```powershell
node .\tools\qualification\fleet-lab\fleet-lab.mjs observe-real --run-id <RUN_ID> --agent-ids-file .\real-agents.json --duration-seconds 60
```

A PASS here upgrades the final report's `nativeRealAgentCohort` field from `NOT_PROVEN` to `PASS`. The virtual 1k phase remains the application/database capacity proof.

## Control-plane restart

Create a local PowerShell script that restarts the isolated Dashboard/control-plane process or service. Then:

```powershell
.\scripts\qualification\fleet-lab\CONTROL-PLANE-RESTART.ps1 `
  -DashboardRepo "C:\lab\insideer-eye-dashboard-pass11-fleet-lab-ready" `
  -RunId <RUN_ID> `
  -RestartScriptPath "C:\lab\restart-insideer-dashboard.ps1" `
  -BaseUrl "http://127.0.0.1:3000"
```

The stage probes an authenticated Agent policy route every 250 ms. PASS requires a healthy preflight, at least one failed/5xx/network probe after restart starts, and at least two consecutive healthy probes afterward. No observable outage is `INCONCLUSIVE`.

## Certificate rotation phase

Restart the isolated Dashboard with:

```powershell
$env:AGENT_AUTH_MODE = "mtls-proxy"
$env:TRUST_PROXY = "true"
$env:TRUST_PROXY_NETWORK_BOUNDARY = "enforced"
$env:TRUST_PROXY_SHARED_SECRET = $env:FLEET_LAB_PROXY_SECRET
```

Then run:

```powershell
node .\tools\qualification\fleet-lab\fleet-lab.mjs cert-rotation --run-id <RUN_ID> --clients 50 --grace-seconds 5
```

The trusted metadata uses the real application contract: `x-insideer-mtls-verified: success`, SHA-256 fingerprint, and matching certificate serial. This phase is intentionally labeled **application identity lifecycle** evidence. A production GA claim still needs separate evidence from the real TLS ingress/CA chain.

## Finalize

Optionally configure `GA_HARNESS_TOKEN` on both the isolated Dashboard and the finalizer environment. Successful finalization posts the reconnect drill, control-plane restart drill, and scale result into the existing GA evidence API / Platform Health evidence store.

```powershell
node .\tools\qualification\fleet-lab\fleet-lab.mjs finalize --run-id <RUN_ID>
```

Fleet control-plane PASS requires all of:

- 50–100 client correctness phase PASS;
- 1,000+ virtual client phase PASS;
- reconnect recovery PASS;
- safe command storm PASS;
- post-fault `expired_cursor` rebase PASS;
- update-ring convergence PASS;
- observable control-plane outage + recovery PASS;
- application certificate-rotation PASS.

The final result does not silently promote app-layer mTLS metadata into production TLS ingress proof.

## Cleanup

After copying non-secret evidence:

```powershell
node .\tools\qualification\fleet-lab\fleet-lab.mjs cleanup --run-id <RUN_ID>
```

Cleanup targets only exact IDs derived from that Run ID. It does not wildcard-delete other Fleet Lab runs.
