# Coordinated Windows acceptance — scoped same-host evidence

CLEAN_MACHINE_ACCEPTANCE_VERIFIED=NO. No clean Windows machine is available. This package is an unsigned internal development candidate, not a qualified production installer. No live operation is authorized by this checklist.

Before scheduling, bind one approval to the exact machine/OS/SID, artifact hashes, clean VM snapshot, paths, TLS/mTLS authority, synthetic scope/identities, approved SQL/role operations, one fresh enrollment, resource floor, ownership controls, allowed harmless actions and shutdown/rollback. Do not copy another machine's identity, DPAPI ciphertext or database. The author's installed InsideerEyeAgent is excluded. Its name and global state paths prevent safe side-by-side SCM acceptance on the current machine.

| Step | Required acceptance evidence | Current result |
|---|---|---|
| Private access/download | Authorized teammate access; actual approved version-specific assets and independently checked digests | NOT_EXECUTED |
| Dependencies/config | Windows x64, PowerShell7, approved signing/PKI; Node22.16/npm10.9.2/PostgreSQL16.16 only on full-local developer host; no hidden author paths | NOT_EXECUTED |
| Database bootstrap | Dedicated owner; exact runtime/scheduler/provider roles, ordered47 migrations, reviewed grants/RLS and denied mutations; owner absent from app runtime | PASS same-host from published distribution; independent host still unverified |
| Package admission | Check ZIP and payload manifests before mutation; reject tamper, foreign destination, bad config, wrong publisher and existing foreign service | Offline checks PASS; native install pending |
| Installation | Standard-user denial; authorized admin install; exact LocalSystem SCM path/DACL and protected state; no automatic enrollment or Companion bridge | NOT_EXECUTED |
| First start/enrollment | Expected fail-closed pre-enrollment state; one separately approved fresh-device enrollment through secure input and origin pin; correct DPAPI scope | NOT_EXECUTED |
| Connected operation | Backend ready only after scheduler cycle; real authenticated heartbeat/telemetry/UI with scope isolation; production service transport profile remains mandatory | NOT_EXECUTED on clean host |
| Service recovery | Bounded SCM stop/start, restart/recovery settings, duplicate instance denial, backend/network/dependency outages and reconnect | NOT_EXECUTED |
| State preservation | Same-device identity, nonce history, policy and durable journal survive service restart and supported upgrade; never clear uncertainty | NOT_EXECUTED on clean host |
| Second Windows user | Genuine separate standard-user SID cannot read/modify service identity, journal or private pipes; test authorized user-visible UI separately | NOT_EXECUTED |
| Upgrade/rollback | Signed package/publisher and schema compatibility checks; interruption preserves old payload/state; rollback from authorized VM snapshot | NOT_EXECUTED |
| Uninstall | Owned SCM/payload only; preserve identity/journal/config/unknown files by default; disposal only separately approved | NOT_EXECUTED |
| Closure | Exact PID/creation/exe/job ownership, closed listeners, clean DB stop if owned, watchdog ACK; redact support export | NOT_EXECUTED on clean host |

Employee Companion is not a separate qualified installer. Managed session bridge remains disabled. A VM-only privileged/SID/ETW suite must not be replaced by administrator approximations.

Historical independent action-effect attribution remains NOT_VERIFIED. A separate future harmless disposable-action test must produce an independently attributed execution witness across interruption; database idempotency or unchanged policy-cache bytes cannot prove exactly-once effects. Do not reopen the delivered historical command.

## Published-package evidence

Fresh download/inventory, owner-independent locked dependency install, canonical native bootstrap, roles/grants/catalog/RLS, production Backend/scheduler readiness, real authorized UI login, foreign-environment403 and independent read-back are now verified on the same host. [Staged evidence and limits](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/PUBLISHED_ACCEPTANCE.md). The table's independent-host/SCM/second-user requirements remain open. No installed service or enrolled Agent was activated during this acceptance.
