# Behavior Intelligence engineering preview

This opt-in workspace extends the existing shared Windows/Linux Backend and PostgreSQL database. The controlled PostgreSQL/Backend/scheduler/model runtime passed its documented core checkpoints on10December2026; screenshot automation failed afterward and the full window remains FAIL. Concurrent authenticated Windows/Linux operation, telemetry persistence and signed diagnostics are retained as separate native runtime evidence; this does not establish an eligible full native user-day. The subsequent authenticated native-desktop review and independent read-only retained-result checks passed; the original failed window remains preserved separately. Existing immutable Windows and Linux releases remain unchanged. Current source version: **0.63.3-r13.7-operations-preview**.

## What is implemented

Overview surfaces retained native behavioral review signals separately from controlled-input results. Identity and endpoint investigation links select exact user/endpoint associations in the authorized retained view. These are navigation filters, not grants of access. No model execution occurs when opening a workspace.


The `/behavior-intelligence` workspace shows scoped endpoint platforms, retained user-day analyses, source coverage, behavioral baselines, raw scores, evidence references and append-only analyst reviews. `risk.view` controls reads; `detections.manage` controls prepare/run; `users.manage` controls explicit actor bindings; `incidents.manage` controls review. Existing environment authorization and CSRF protection apply. A provider or database failure renders unavailable; missing data never appears as genuine zero activity.

Preparation and inference have independent, default-off switches. No model dependency is required for ordinary Agent, Backend, scheduler or Dashboard operation. No score triggers an endpoint action or employment decision.

## Frozen model contract

| Input | Identity |
|---|---|
| Model | `5708b979154a3ad92570d073535411a53246d3391d0cfa74a1c8267fc099a708` |
| run.json | `254c4604e8e34f6862ad567da4aec810386468f7c2875924228a88411f3bab09` |
| Ordered feature schema | `a0fb9c6e152422e61138fd804485ea8b069fec16dce2a6077bbb4d0fd7c08c7c` |
| Engine | XGBoost 2.1.4, CPU, 200 trees, binary:logistic |
| Fixed raw-score threshold | `0.9703136060237885` |

The worker verifies both artifact hashes, run metadata and model feature names. For logon, file and device events, in that order, the vector contains count, previous-30-observed-row mean, sample standard deviation (`ddof=1`), z-score and cold indicator; Monday-zero weekday and weekend follow. Current-day observations are excluded from history. Five prior observations are required for non-cold statistics. Cold mean/std/z are zero; zero-variance z is zero. The final matrix is Float32. The little-endian vector hash, schema, model, date, scope, source IDs and uncertainty are retained.

The decision unit is a closed observed user-day. Version 1 accepts UTC days explicitly. It refuses unqualified timezone substitution. Raw `Booster.predict` scores are **not calibrated probabilities**, real-time detections or proof of misconduct.

## Real telemetry mapping and coverage gaps

| Model category | Existing normalized events | Acceptance boundary |
|---|---|---|
| logon_events | user_login, session_logon, session_logoff | Actual OS actor, native event provenance and scoped directory binding; session snapshots excluded |
| file_events | file_created, file_read, file_written, file_modified, file_copied, file_moved, file_deleted, file_uploaded | Actual acting user; foreground-process context or unresolved source process does not establish file ownership |
| device_events | usb_connected, usb_removed | Actual acting user; endpoint device inventories and machine owners do not establish the actor |

Bindings map an observed endpoint-local SID/identity to an active IAM user within the same tenant, organization and environment. No raw user identifier enters the predictor. Conflicting duplicate events and ambiguous bindings fail closed. Genuine partial observations are retained as partial; a partial observation invalidates complete coverage for that category.

A complete count, including zero, needs independently retained full-day provider coverage for every bound endpoint. The browser cannot assert completeness. Current Windows/Linux providers do **not yet establish universal gap-free user-attributed coverage**, especially for file/device actions. The preview therefore blocks scoring where that evidence is absent. Do not insert complete coverage records merely to obtain scores. The training day union included email and HTTP in addition to the three predictor sources; this endpoint-only union is an explicit distribution difference. Missing telemetry, cold history and inference failure remain separate states.

## Setup in an authorized disposable environment

1. Follow [database setup](DATABASE_SETUP.md). This source adds migration `048_behavior_intelligence.sql` after the historical 47 migrations: **48 total**. Reapply the canonical runtime/scheduler grants with setup authority. Never migrate the retained qualification database for this feature.
2. Create a private inference virtual environment using Python 3.12. Install the hash-locked Windows CPython3.12 dependencies from `deployment/behavior-intelligence/requirements-win312.lock`. The three wheels are `xgboost-cpu==2.1.4`, NumPy and SciPy. Use `pip install --require-hashes -r ...`; offline deployment also supplies `--no-index --find-links <verified-wheel-directory>`. Other OS/Python wheel sets need their own verified lock before installation. No training stack, pandas, scikit-learn or joblib is required.
3. In a private, administrator-owned model directory, copy only the canonical `runs/time_endpoint_s42/xgboost.json` and `run.json` from the owner's supplied archive. Verify the hashes above. Do not import duplicate runs, held-out data, private paths, pickle/joblib files or signing keys. Keep the directory read-only to the worker account.
4. Contract inspection performs no inference:

```text
<private-venv-python> -I -B deployment/behavior-intelligence/inference_worker.py --model-dir <absolute-private-model-directory> --inspect-contract
```

5. Inject absolute `BEHAVIOR_PYTHON` and `BEHAVIOR_MODEL_DIR` through the protected runtime configuration. Keep both switches zero until the appropriate data-processing and inference authorization. Enable `BEHAVIOR_ANALYSIS_ENABLED=1` only for approved closed-day aggregation; independently enable `BEHAVIOR_INFERENCE_ENABLED=1` only after model evaluation is authorized. Preparation, inference and ordinary product startup are distinct operations.
6. The existing scheduler, when enabled for inference, calls `/api/internal/behavior-intelligence/run` with its existing scheduler token. It processes one due prepared job per cycle, under a database-clock lease. Concurrent calls cannot commit two outcomes; stale attempt tokens cannot finalize. With separately authorized `BEHAVIOR_AUTO_PREPARE_ENABLED=1`, each cycle rotates through the existing authorized tenant registry and prepares at most one eligible user for the previous closed UTC day. Eligibility requires a bound active identity, native observations and complete retained coverage for all categories on every bound endpoint; aggregation repeats all attribution/coverage checks. Existing immutable daily inputs prevent duplicate preparation. Historical backfill and late-data revisions remain explicit operator operations. Failed results require investigation; no automatic retry silently changes a completed outcome.

The fixed Python worker receives only the 17-feature vector and digests; database URLs, bearer tokens and user identifiers are not forwarded. Requests, stdout and stderr are bounded, CPU threads are limited and execution has a 15-second deadline. Child failures never become successful scores.

## Qualification and interpretation

Pure feature, actor/coverage, platform-control and worker-transport tests use clearly synthetic fixtures; they establish contracts, not actual model or native endpoint performance. The supplied historical run reports validation ROC-AUC 0.9961289279186064, average precision 0.556408536386563, precision 0.43646408839779005 and recall 0.3910891089108911. ROC-AUC is not detection accuracy. No final held-out test evaluation was supplied. No retraining, held-out evaluation or production generalization claim is made.

Controlled frozen-model predictions and identical-vector reproducibility passed; fresh48-migration role/grant/catalog/RLS checks passed. The later authenticated desktop/mobile UI inspection and independent read-only SQL witnesses verified the unchanged retained outcomes and scope denial without rerunning inference. Pending: broader queue concurrency tests; authorized real telemetry aggregation; append-only analyst-review mutation acceptance; simultaneous dedicated Windows/Linux identities against the same Backend; failure/reconnection and independent cleanup. Hosted CI and development CLI integration do not qualify Windows Service installation or independent clean-machine deployment.

See [architecture](ARCHITECTURE.md), [operations](../OPERATIONS_RUNBOOK.md), [security](../../SECURITY.md) and [the existing published acceptance evidence](PUBLISHED_ACCEPTANCE.md).


### Windows access evidence and model compatibility

The beta.6 Windows candidate can report opt-in audited write access (`file_write_access`, `AUDITED_ACCESS_USED`) alongside watcher observations. These are separate investigation facts, not extra CERT file-operation rows. Correlated transfers cannot establish completed operations; device presence cannot establish a human actor. The normalization adapter excludes these overlapping/unsupported observations from model counts and retains omission reasons. Known system/service principals are excluded even if a directory binding was supplied. Native file watching with foreground-only context remains unattributed. The frozen model, schema order, rolling features and threshold are unchanged; incomplete daily coverage remains unavailable rather than zero.

## Source-backed preparation contract

Migration 49 adds immutable native source-event proof to actor bindings. An authorized administrator selects an actual endpoint event and an active scoped directory identity; endpoint owner names or foreground activity cannot establish the binding. Existing bindings without source proof remain retained and are unverified for new native preparation. Windows Security 4663 proves its subject principal and audited write access; it remains excluded from completed file-operation counts.

Authenticated Agent batches accept `behavior_coverage_report` with the strict `behavior-source-coverage-v1` receipt. The registered platform, actor, ordered digest chain, UTC and monotonic interval, scope, generation and loss evidence are validated. Raw source reports arriving before a directory binding remain retained; binding catches up their projection. Duplicate retries project the authoritative stored event, so a downstream coverage failure can recover without recollection or accepting changed duplicate contents.

Daily preparation reduces adjacent receipts from one qualified provider and scope. Gaps, conflicting generations, unknown losses and partial intervals cannot establish complete coverage or genuine zero counts. Only events matching that provider/scope contribute to an eligible category, preventing overlapping inotify, audit-access and correlation providers from inflating the frozen model inputs. Partial interval boundaries retain their actual UTC extent.

The scheduler considers closed observed days in the preceding 31 days, with bounded catch-up. It reuses the same eligibility and feature calculation as analyst preparation. Changed source evidence creates a new immutable input identity; an earlier blocked preparation does not permanently prevent corrected source evidence from becoming eligible. Inference remains separately controlled and never triggers an endpoint response.

The Linux audit dispatcher integration is an explicit operating-system provider. Its root-owned adapter and metadata journal remain separate from the non-root Agent, which only reads an immutable group-readable sanitized spool. The native dispatcher, kernel and reader continuity must be verified before complete receipts are emitted. Native syscall counts and CERT file-row counts are not asserted to have identical observational granularity; production calibration remains unverified. Controlled fixtures are explicitly separate from native collection and do not establish a completed native day.
