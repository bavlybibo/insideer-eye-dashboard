# Zeek adapter (conn.log / dns.log / ssl.log)

REQUIRED v0.1 source adapter. Implementation:
`sensor-source/crates/insideer-network-sensor/src/adapters/zeek.rs`

- Parses Zeek ASCII-JSON logs (unset fields omitted), validated against the
  pinned container `zeek/zeek:6.0` (Zeek 6.0.4) — see
  `packaging/zeek.version.txt`.
- Produces canonical NetworkFlowV1 / DNSObservationV1 / TLSObservationV1 only;
  never a Dashboard view model.
- Fail-closed per record with the closed AdapterErrorCode set; oversized
  lines are rejected (never truncated); timestamps must be finite and
  non-negative.
- Direction is classified ONLY from configured `internalCidrs` zoning.

Fixtures: `fixtures/source/*.log` (positive), `fixtures/negative/*` (malformed,
missing-field, oversized, skew, duplicate), `fixtures/canonical/` (outputs),
`fixtures/expected/` (per-record expected JSON).
