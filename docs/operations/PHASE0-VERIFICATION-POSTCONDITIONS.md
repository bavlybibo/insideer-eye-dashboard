# Phase 0 verification postconditions

This document defines when INSIDEER EYE may use the word `Verified` for endpoint operations. It is intentionally narrower than execution/provider success.

## Canonical stages

1. **Requested** — an exact action and target were recorded.
2. **Authorized** — policy/RBAC/approval requirements were satisfied.
3. **Dispatched** — the action was handed to the execution provider or Agent.
4. **Executed / provider reported** — the provider reported that its execution path completed.
5. **Verification pending** — execution was reported, but the desired endpoint state has not yet been proven from a fresh observation.
6. **Verified** — a defined postcondition was observed after execution with source, target, and observation time recorded.
7. **Partial / pending reboot / failed / unknown** — the evidence does not justify verified closure.

`Agent reported`, `provider reported`, an exit code, and a success-shaped provider receipt are evidence about execution. They are not independent postcondition evidence.

## Patch install/update

A patch is independently verified only when the exact target update/KB or package identity is reconciled against a fresh endpoint/provider observation and the desired state is satisfied. If reboot is required and unresolved, the result remains `pending reboot` or `verification pending`.

WUA aggregate result values and provider `verified` receipts alone do not satisfy this gate.

## Software install/update

A software operation is independently verified only when the exact package/product identifier and expected target version or intended absence are observed after execution. A successful WinGet/process exit alone remains `Agent reported`/`verification pending`.

## Isolation / containment

A containment action is independently verified only when a fresh observation demonstrates the expected isolation/containment state using the defined endpoint/provider check. A command-handler boolean or acknowledgement alone is execution evidence, not endpoint-state proof.

## Recovery / rollback

Recovery is verified only when the expected restored state is freshly observed after the rollback/recovery action. A rollback invocation or signed update transaction alone does not prove the recovered endpoint state.

## Evidence requirements

A `Verified` outcome should retain or reference, where the action supports it:

- target identity;
- requested postcondition;
- verifier/source;
- observation timestamp after execution;
- observed state/value/version;
- reboot state when relevant;
- correlation to the action/attempt/case;
- evidence hash/receipt where available.

If these facts are unavailable, the truthful terminal state is not `Verified`.
