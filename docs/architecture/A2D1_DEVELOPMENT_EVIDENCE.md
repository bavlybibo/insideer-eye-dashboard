# A2D1 development evidence

## Result

- Final state: `BLOCKED`.
- Contract Authority 1.4 is aligned at bundle SHA-256 `5283a1c00f40d549602d1de391e71cff1312b3091373f1717e660c9fe1e40f8c`.
- Agent source is H13 `0.20.0-beta.3`, candidate core `99a4cb5015dc52b00679ddfc956130708cc7adf13e179b843b7010297b2e8f8e`.
- Dashboard source is `0.63.3-r13.5-product-language-states`.
- IAM-B remains `BLOCKED / SHADOW_CAPABLE / LEGACY authoritative`; IAM-C was not started.

## Development runtime evidence

Authenticated browser review used the populated local PostgreSQL development fixture and the protected Dashboard runtime at a 1440 by 1000 desktop viewport. This evidence proves rendering and API integration against development data only. It is not a substitute for H13 live Windows qualification.

Reviewed surfaces:

- Agents Fleet: 50 populated records and explicit offline/stale fleet truth.
- Agent Detail: ten canonical sensors, policy lifecycle, endpoint operations, activity, commands, support, and privacy boundaries.
- Endpoint Control: selected-Agent deep link, current process snapshot, process history, foreground, clipboard, file, USB, network, detection, investigation, exposure, enterprise, hunting, runtime readiness, policy, and telemetry panels.
- Support: populated ticket queue, conversation state, identity/case context, and the zero-session view-only consent entry state.

Concrete defects corrected during reverse UI audit:

- Canonical sensor tab badge used six raw records instead of the ten-sensor contract.
- Policy ETag rendered its full base64 payload and overflowed the detail surface.
- Endpoint Control ignored the selected `agent` query parameter.
- Current-process SQL concatenation parsed the PID JSON token incorrectly because of PostgreSQL operator precedence.
- Endpoint Control selected an arbitrary device-linked event identity instead of the exact enrollment owner.
- Endpoint telemetry counts came from one user slice instead of all events for the selected device.
- Endpoint Policy & Health rendered six legacy sensor records and did not normalize legacy `healthy` to canonical `active`.

## Truth boundaries retained

- Process current state is bounded reconciliation; event history is separate and paged.
- Foreground is process/session metadata only and may be unavailable in service mode.
- Clipboard is change/format metadata only; content is never collected.
- File and removable observations do not claim exact copy/paste causality or raw paths.
- Network is bounded connection/listener metadata without packet inspection or complete-history claims.
- Remote-support authorization and provider capability remain separate. The fixture had zero sessions, so screen, control, JIT, expiry, revocation, and provider receipts remain live-unverified.
- H13 enrollment advertises 40 capabilities. Dashboard registry labels for secure support, attended view/control, and JIT are not treated as enrollment proof; the five remote-support media/action capabilities remain separately provider-attested.
- The 23 safe command types have source/catalog parity, but zero live terminal command types or verified results were present for the selected offline fixture Agent.

## Blocking qualification gaps

- No disposable Windows endpoint running the real H13 build was identified.
- No enrollment, heartbeat 1.1, authority receipt v2, policy receipt, sensor-quality, telemetry, command, reconnect, degradation, or rollback evidence was captured from a live H13 endpoint.
- No attended remote-support provider session existed for browser proof.
- Therefore no capability is promoted to `FULLY_PROVEN`, A2D1 cannot pass, and readiness for IAM-C remains `NO`.

## Q1 exact-runtime and native qualification

- Dashboard exact runtime: Node `22.16.0`, npm `10.9.2`.
- Package-lock SHA-256: `dea02a802d6478063f57403b7daa38c087fd266f83f9af73f51927be0aade43b`.
- Production build ID: `-LPjAs8o5rs04IkPdT447`; BUILD_ID SHA-256: `4f2e01a93273a09ba00cde90b8dbf6d74fbceb9aba7314e262f23fb8733c186a`.
- Exact production runtime: `/api/health/live` and `/api/health/ready` returned HTTP 200.
- Canonical Docker console image: `sha256:8e6b0885bf36ae1d9e1365d7b66cb3fb0b9086f8ac6704763b3372d0b5fc466e`, runtime user `insideer`, healthy.
- Canonical migration state: 43 migrations through `043_a2d1_authority_receipts_and_endpoint_queries.sql`; migrator exited 0.
- Exact H13 ZIP SHA-256: `34bb06d561d7ef5482542748fbf7b1524ea7da53918d969a1522a163c01846af`; immutable pre/post verification passed.
- Elevated Windows native qualification on `FOX`: exact-package verdict `PASS`, complete native matrix `true`, all 13 qualification gates passed with zero required skips.
- Previously blocked native tests passed: live ETW statistics, registry ETW restart generation, and parent-reparse rejection.
- Full H13 Rust suite: 152/152 passed under elevation.
- These results qualify the immutable package and native host behavior. They do not constitute live enrolled-endpoint or Dashboard E2E proof.

## Verification ledger

- Dashboard typecheck: pass.
- Dashboard unit suite: 195/195 pass.
- A2D1 focused regression suite: 5/5 pass.
- Live-source Agent/Dashboard convergence audit: 934/934 pass before the final UI-only fixes and 934/934 pass afterward.
- Connected Experience Authority 1.4 audit: 53/53 pass.
- Lint: 1,020 files pass.
- IAM-B implementation audit: pass, still shadow-only and blocked by `OIDC_MATURE_LIBRARY_FAIL`.
- Remote-support state-machine audit: 26/26 pass.
- Remote-support RBAC/step-up audit: 29/29 pass.
- R10 source audit: 41/41 pass; R11 persistence audit: 37/37 pass.
- Exact Node `npm run build`: pass, including TypeScript, 127 static pages, and route tracing.
- Complete Dashboard quality chain: pass with no budget exception; R8 architecture audit 27/27 and codebase audit pass.
- Canonical Docker build and runtime: pass; console healthy, scheduler active, migrator exited 0, health live/ready HTTP 200.
- H13 exact-package elevated Windows qualification: pass; `cargo test` 152/152 and complete native matrix.
- Capability evidence matrix: 77 explicit Q1 records, 0 `FULLY_PROVEN`, 3 `PARTIAL_BY_DESIGN`, 74 `UNVERIFIED`.
