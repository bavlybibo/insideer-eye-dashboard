# A2D5.5 Agent Runtime Review

Date: 2026-10-21

## Final source identity

- Commit: `c249e0c26bd844fe71469cbe8d5771584cd7e6b4`
- Tree: `13cf16516e57cfa50050f52319ebb027027de3d3`
- Version: `0.20.0-beta.5`
- Package identity: NOT ISSUED; Rust source and lockfile changed and require a fresh safe-Windows build.

## Gate results

| Gate | Result |
| --- | --- |
| `cargo fmt --check` | PASS |
| `cargo check --locked` | PASS |
| strict Clippy, all targets/features | PASS |
| source/contracts | 1036/1036 PASS |
| Contract Authority | 22/22 PASS |
| provider/truth audit | 20/20 PASS |
| repository regression | 40/40 PASS |
| RustSec | PASS, 0 known vulnerabilities after point updates |
| native unit suite on current host | 164/168 PASS |

The four native test failures are environment-classified: symlink privilege unavailable, restore privilege unavailable, and two ETW session `AlreadyExist` conflicts. A transient parallel MSVC temp-object linker failure disappeared under `--jobs 1`. No 168/168 claim is made.

## Supply-chain correction

RustSec advisories published 2026-10-19 and 2026-10-20 affected locked versions. `webpki-roots` moved from 1.0.9 to 1.0.10 and `rustls-webpki` from 0.103.15 to 0.103.16. `Cargo.toml` did not change. The final audit loaded 1,348 advisories and found 0 vulnerabilities.

## Runtime observation

The read-only process sample for PID 4700 showed approximately 44.98 MiB working set, 57.42 MiB private memory, 1,276 handles and 80 threads. This process was not rebound to an exact A2D5.5 package identity, so the numbers are observational only and are not Windows qualification evidence.

## Hot-loop and concurrency review

- Retry/backoff remains bounded; permanent 4xx outcomes are not retried as transient transport failures.
- Critical runtime tasks are supervised and unexpected exit requests fail-closed shutdown.
- Event queues and source-isolated ETW buses are bounded; overflow/loss counters are explicit.
- No unbounded spawn, unbounded channel, zero-delay retry or lock-held-across-await regression was found by the static and 40-suite audits.
- Policy swaps, command transitions, session reconciliation and shutdown use typed state and bounded grace periods.
- Exact process response remains bound to PID plus observed start time.
- No arbitrary remote shell was added.

## Windows boundary

FOX was not modified. No install, uninstall, package replacement, service mutation or destructive native qualification was performed. Safe Windows-native build, package identity and 168/168 qualification remain mandatory before A2D5 can close.
