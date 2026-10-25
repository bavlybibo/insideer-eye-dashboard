import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const fleet = fs.readFileSync(new URL("../../src/services/agent-control-plane/fleet.service.ts", import.meta.url), "utf8");
const contract = JSON.parse(fs.readFileSync(new URL("../../SECURITY_POSTURE_CONTRACT.json", import.meta.url), "utf8"));

test("Pass 5 Fleet readiness reports actual auth mode instead of bearer-era planned-mTLS text", () => {
  assert.match(fleet, /config\.authMode === "mtls-proxy"/);
  assert.match(fleet, /Trusted mTLS ingress device identity/);
  assert.match(fleet, /Legacy scoped bearer credential compatibility mode/);
  assert.doesNotMatch(fleet, /bearer_credential_now_mtls_planned|production mTLS handoff prepared|Bearer Agent credential/);
});

test("Pass 5 cross-component security posture contract pins provenance and verification semantics", () => {
  assert.equal(contract.productionAgentAuthMode, "mtls-proxy");
  assert.equal(contract.sessionBridgeProtocol, 2);
  assert.equal(contract.sessionBridgePipeOwner, "LocalSystem");
  assert.equal(contract.sessionBridgeProcessProvenance, "system-launched-ephemeral-one-action");
  assert.equal(contract.sessionBridgeAcknowledgement, "interactive-process-execution-report-not-control-plane-verification");
});
