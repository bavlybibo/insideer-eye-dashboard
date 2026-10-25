# Network Contract Starter

This isolated Rust crate demonstrates one deterministic boundary: transform a Zeek `conn.log` JSON record into the proposed `NetworkFlowV1` contract without inventing endpoint attribution. It is reference code, not production code and not a deployable sensor.

Run:

```text
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

The fixture uses IANA documentation networks and `.test` names. `sourceType=zeek` describes fixture shape only; `truthState=simulated` prevents it from being mistaken for provider-observed evidence.
