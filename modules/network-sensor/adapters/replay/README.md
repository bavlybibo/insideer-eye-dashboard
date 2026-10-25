# PCAP replay adapter (through pinned Zeek)

REQUIRED v0.1 test adapter. Implementation:
`sensor-source/crates/insideer-network-sensor/src/adapters/replay.rs` +
`src/pcap.rs` (synthetic capture writer).

Flow: synthetic or lab PCAP -> `zeek/zeek:6.0` container (pinned digest in
`packaging/zeek.version.txt`) -> JSON conn/dns/ssl logs -> UID determinization
(content-derived SHA-256 surrogates replace Zeek's random UIDs) -> canonical
records with `sourceType=pcap_replay`, `collectionMode=replay`.

Determinism: PROVEN — `scripts/replay_determinism.sh` replays twice and
asserts byte-identical canonical output; manifest at
`artifacts/replay-<timestamp>.sha256`.
