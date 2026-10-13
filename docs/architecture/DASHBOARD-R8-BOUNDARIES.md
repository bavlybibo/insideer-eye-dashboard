# Dashboard R8 Architecture Boundaries

R8 is a behavior-preserving architecture cleanup for the standalone Insideer Eye Dashboard. It does not embed the Windows Agent and does not change the `agent-control-v1` / `employee-support-r7-v2` external product boundary.

## Enforced boundaries

- **Dependency graph:** zero known TypeScript circular dependency components.
- **Graph engine:** shared graph algorithms depend on `graph-engine-types`, never the UI component.
- **Incident case actions:** action contracts are independent from drawer/field implementations.
- **Agent policy authoring:** editable policy contracts live in `src/types`; policy persistence lives in `src/repositories/soc`.
- **Response workflow:** request, transition, provider receipt and verification commands are independently reviewable behind `response.service.ts`.
- **Network contracts:** `@/types/network` remains the stable facade while domain contracts are partitioned by concern.
- **Endpoint intelligence:** presentation, risk scoring and activity aggregation are separate modules behind the existing facade.
- **External Agent:** Rust/Cargo source, Agent binaries and installer/build tooling are forbidden from Dashboard releases.

## Bounded legacy debt

R8 intentionally does not rewrite every database-backed service. The R8 architecture gate records a ceiling of 55 services with direct `getPostgresClient` access. New direct service-layer database coupling must not increase that number; follow-up repository refactors should reduce it incrementally.

The R8 gate also limits 350+ line TS/TSX hotspots to the current ceiling of 12. This is a regression ceiling, not a target architecture. Future cleanup should lower it without raising global size limits.

## Production proof

Source and contract gates are not substitutes for dependency-backed compilation or runtime verification. Promotion still requires `npm ci`, TypeScript typecheck, Next production build, PostgreSQL migration/RLS tests, and external Agent interoperability tests on the release environment.
