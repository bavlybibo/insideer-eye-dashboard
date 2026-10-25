# OIDC Migration — Closure Pass 5

`OIDC-MATURE-LIBRARY` remains **FAIL**.

The legacy verifier is isolated behind the application auth interface to reduce blast radius. The current environment cannot legitimately resolve and lock a maintained JOSE/OIDC dependency, so no random source was vendored and no undeclared transitive import is treated as permanent architecture.

On a registry-enabled build host, add a maintained declared JOSE/OIDC implementation, regenerate the real npm lockfile, preserve existing application policy/MFA interfaces, and test signature/algorithm allowlist, issuer, audience, azp, exp, nbf, iat, nonce, state, PKCE, kid selection, unknown-kid refresh and JWKS rotation, including malicious combinations.
