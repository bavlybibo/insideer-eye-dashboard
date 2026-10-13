# mTLS Ingress Deployment and Qualification — Closure Pass 5

## Supported production model

External Agent → **mTLS ingress** → validated client certificate → external identity headers stripped → canonical peer metadata injected → authenticated/restricted backend hop → Dashboard.

The Dashboard must not be directly reachable on a path that bypasses this ingress boundary.

## Application-side conditions

The source requires:

- `AGENT_AUTH_MODE=mtls-proxy` for the production mTLS model;
- an explicit declaration that the trusted ingress/network boundary is enforced;
- authenticated backend hop using the current proxy shared secret or the single previous secret while its explicit overlap window remains valid.

External client-supplied mTLS metadata is ignored/rejected unless that boundary is satisfied.

## Shared-secret rotation

Maintain one current hop secret. During rotation only, configure one previous secret with an explicit expiration. After expiration the previous value must be rejected and removed. Do not log either secret.

## Required integration qualification

Execute with a real CA/ingress:

- valid certificate;
- unknown certificate;
- revoked certificate;
- expired certificate;
- wrong device/tenant/environment;
- fingerprint mismatch;
- stored-serial missing from peer;
- stored-serial mismatch;
- rotated old/new credentials;
- direct backend bypass attempt;
- spoofed external identity headers;
- proof that ingress strips/replaces spoofable metadata;
- wrong/expired previous proxy secret;
- backend path/network restriction.

Until those run, mTLS remains **source/unit PASS, integration BLOCKED**.
