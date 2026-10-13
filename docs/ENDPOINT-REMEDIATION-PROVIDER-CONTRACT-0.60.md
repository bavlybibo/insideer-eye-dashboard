# Endpoint Remediation Provider Contract — 0.60

## Purpose

INSIDEER EYE 0.60 separates remediation policy/approval from endpoint execution. The Dashboard does not claim that Native Agent 0.19.1 can install arbitrary patches or enforce general application elevation. Agent 0.19.1 adds a typed endpoint-operations provider contract, but patch/software work still remains provider-attested when the endpoint reports `provider_required`. A trusted adapter may claim bounded work and return execution receipts.

## Authentication

The legacy deployment-global `ENDPOINT_REMEDIATION_PROVIDER_TOKEN_SHA256` model is retired. Provider execution is disabled by default and is enabled only with:

```text
ENDPOINT_REMEDIATION_PROVIDER_AUTH_MODE=scoped_database
```

Each provider receives a workload credential shaped as `ieprov_<credential-id>.<secret>`. Only the SHA-256 digest of the complete credential is stored in `remediation_provider_identities`; the plaintext is provisioned to the workload and must not be written to Dashboard configuration. The identity is bound to one tenant, may be narrowed to organization/environment, has an explicit `patch`/`privilege` capability set, and can be rotated or revoked independently.

The current recovery candidate still uses a scoped bearer workload credential at the HTTP boundary. End-to-end workload mTLS remains a separate qualification blocker and must not be represented as complete.

## Work claim

`GET /api/remediation/provider/work?limit=25`

Authorization:

```text
Authorization: Bearer ieprov_<credential-id>.<secret>
```

The cross-scope queue contains only work kind, protected resource ID, scope identifiers, queue state and lease timestamps. The actual patch/JIT payload is loaded only after entering the exact tenant/organization/environment RLS scope.

Work leases expire after five minutes and are claimed with `FOR UPDATE SKIP LOCKED`. Lease start, expiry, retry scheduling, reclaim, and stale-owner checks use PostgreSQL `now()`; a per-claim PostgreSQL-generated lease token prevents stale workers from completing a newer claim. A paused patch campaign is re-queued rather than discarded. Terminal/non-actionable work is closed without exposing protected payload.

## Patch trust boundary

A patch work item is claimable only when:

- the campaign is in active deployment state;
- catalog state is available;
- `trust.sourceVerified=true`;
- if a remote package locator exists, an exact SHA-256 digest is present;
- the endpoint is a materialized campaign target.

The adapter must treat the catalog provider/provider patch ID and optional pinned package hash as the execution authority. It must not reinterpret free-form strings as shell commands.

## Receipts

`POST /api/remediation/provider/receipts`

Patch receipt states:

- `installed`
- `reboot_pending`
- `verified`
- `failed`
- `rolled_back`

With the default `inventory_version` verification strategy, `installed` and `verified` provider receipts do **not** by themselves make the endpoint successful. INSIDEER EYE waits for a later software-inventory snapshot containing the exact target version. `provider_receipt` may be selected only when the organization explicitly trusts the adapter as the verification authority.

Privilege receipt states:

- `active`
- `completed`
- `failed`

An expired JIT request is never handed to the adapter. Provider enforcement is distinct from policy approval.

## Prohibited provider behavior

The 0.60 contract does not authorize:

- arbitrary shell/PowerShell;
- arbitrary executable or installer URLs supplied by operators;
- wildcard elevation;
- permanent local Administrators-group membership;
- execution after request expiry;
- treating campaign approval as proof of installation;
- treating installation as proof of remediation without the configured verification evidence.
