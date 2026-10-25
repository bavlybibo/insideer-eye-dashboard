# Network v0.1 Qualification Matrix

| Gate | Required proof |
| --- | --- |
| Parser unit | Zeek conn/dns/ssl positive, malformed, missing, oversized, version cases |
| Contract | Every canonical fixture validates; additional/unknown fields handled per schema |
| Replay determinism | Two clean replays produce identical canonical/detection hashes |
| Dedupe/time | Duplicate, out-of-order, late, skewed observations |
| Integration | Sensor -> batch -> scoped persistence -> API -> detection |
| RLS/IAM | Cross-tenant/org/environment denied; permissions enforced |
| Failure | Disconnect, 429/500/timeout, corrupt queue, disk full, restart mid-batch |
| Performance | >=5,000 source records/sec for 30 minutes on documented hardware; no silent loss |
| Correlation | absent, matched, ambiguous, stale, inferred/provider-verified cases |
| Live | controlled DNS/TCP/TLS in isolated lab, health/reconnect/cleanup |
| Exact package | source/container hash, SBOM, immutable manifest before/after |

Evidence labels: `STATIC_SOURCE`, `DETERMINISTIC_BEHAVIORAL`, `NETWORK_LIVE`, `EXACT_PACKAGE`.

