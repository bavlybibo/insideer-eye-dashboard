# Pass13 Detection Efficacy Evidence

Pass13 adds a first-class evidence store and operator view for ATT&CK-grounded detection efficacy. It does not infer efficacy from enabled rules or feature counts.

The internal ingestion API accepts only `insideer-eye-detection-efficacy-v1` reports through a dedicated `DETECTION_EFFICACY_HARNESS_TOKEN`, validates a bounded payload, and stores the hash-bound result in PostgreSQL under tenant/organization/environment FORCE RLS.

The Detection Engineering `Efficacy` tab displays attack-case recall, ATT&CK technique coverage, benign specificity / false-positive rate, analytic p95 latency, evidence class, and the exact technique IDs still measured as gaps.

Evidence classes remain explicit:

- `synthetic_replay` proves production analytic logic against normalized telemetry only.
- `live_atomic` is reserved for authorized Windows-lab execution with real native sensor and timing evidence.
- `mixed` means both classes are retained for the run.

Synthetic analytic latency must never be presented as endpoint-to-alert latency. Native collection coverage and live Windows execution remain separate qualification gates.
