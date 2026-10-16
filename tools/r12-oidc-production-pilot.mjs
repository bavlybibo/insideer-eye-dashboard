import process from "node:process";

const issuer = process.env.OIDC_ISSUER_URL?.trim();
const clientId = process.env.OIDC_CLIENT_ID?.trim();
const allowedHosts = new Set((process.env.OIDC_PROVIDER_ALLOWED_HOSTS ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean));
const allowedAlgorithms = (process.env.OIDC_SIGNING_ALGORITHMS || "RS256,PS256,ES256").split(",").map((v) => v.trim()).filter(Boolean);
const clientAuth = process.env.OIDC_CLIENT_AUTH_METHOD?.trim() || "client_secret_basic";
if (!issuer || !clientId) throw new Error("OIDC_ISSUER_URL and OIDC_CLIENT_ID are required for the production pilot.");
const issuerUrl = new URL(issuer);
if (issuerUrl.protocol !== "https:") throw new Error("The production OIDC pilot requires an HTTPS issuer.");
if (!allowedHosts.has(issuerUrl.hostname.toLowerCase())) throw new Error("The issuer host is not present in OIDC_PROVIDER_ALLOWED_HOSTS.");
if (!["client_secret_basic", "client_secret_post"].includes(clientAuth)) throw new Error("The production OIDC pilot requires server-side client authentication.");
const canonicalIssuer = issuerUrl.toString().replace(/\/$/u, "");
const response = await fetch(`${canonicalIssuer}/.well-known/openid-configuration`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
if (!response.ok) throw new Error(`OIDC discovery failed with HTTP ${response.status}.`);
const discovery = await response.json();
if (new URL(discovery.issuer).toString().replace(/\/$/u, "") !== canonicalIssuer) throw new Error("Discovery issuer does not exactly match configured issuer.");
if (!discovery.response_types_supported?.includes("code")) throw new Error("Authorization Code is not advertised.");
if (!discovery.code_challenge_methods_supported?.includes("S256")) throw new Error("PKCE S256 is not advertised.");
if (!discovery.id_token_signing_alg_values_supported?.some((alg) => allowedAlgorithms.includes(alg))) throw new Error("No configured ID-token signing algorithm is advertised.");
for (const field of ["authorization_endpoint", "token_endpoint", "jwks_uri"]) {
  const url = new URL(discovery[field]);
  if (url.protocol !== "https:" || !allowedHosts.has(url.hostname.toLowerCase())) throw new Error(`${field} is outside the HTTPS provider allowlist.`);
}
if (discovery.token_endpoint_auth_methods_supported?.length && !discovery.token_endpoint_auth_methods_supported.includes(clientAuth)) throw new Error("Configured token client-auth method is not advertised.");
const authorization = new URL(discovery.authorization_endpoint);
authorization.searchParams.set("client_id", clientId);
authorization.searchParams.set("response_type", "code");
authorization.searchParams.set("scope", "openid profile email");
authorization.searchParams.set("code_challenge_method", "S256");
authorization.searchParams.set("code_challenge", "R12_PILOT_REPLACE_WITH_REAL_PKCE_CHALLENGE");
console.log(JSON.stringify({ status: "discovery-ready", issuer: canonicalIssuer, clientAuth, allowedAlgorithms, authorizationEndpoint: discovery.authorization_endpoint, authorizationFlowTemplate: authorization.toString() }, null, 2));
