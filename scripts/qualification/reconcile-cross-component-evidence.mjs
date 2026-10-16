import fs from "node:fs";
import path from "node:path";

const dashboardRoot = path.resolve(import.meta.dirname, "../..");
const agentRoot = path.resolve(process.argv[2] ?? path.join(dashboardRoot, "..", "ie_pass5_agent"));
const dashboardAudit = fs.readFileSync(path.join(dashboardRoot, "tools/qualification/qualification-recovery-audit.mjs"), "utf8");
const agentAudit = fs.readFileSync(path.join(agentRoot, "tools/qualification/qualification-recovery-audit.mjs"), "utf8");
const dashboardReport = fs.readFileSync(path.join(dashboardRoot, "FINAL_QUALIFICATION_REPORT.md"), "utf8");
const agentReport = fs.readFileSync(path.join(agentRoot, "FINAL_QUALIFICATION_REPORT.md"), "utf8");
const failures = [];

const dashboardContract = fs.readFileSync(path.join(dashboardRoot, "SECURITY_POSTURE_CONTRACT.json"), "utf8");
const agentContract = fs.readFileSync(path.join(agentRoot, "SECURITY_POSTURE_CONTRACT.json"), "utf8");
if (dashboardContract !== agentContract) failures.push("security posture contract differs between Dashboard and Agent");
const contract = JSON.parse(dashboardContract);
if (contract.sessionBridgeProtocol !== 2) failures.push("shared contract does not declare Session Bridge protocol v2");
if (contract.sessionBridgeProcessProvenance !== "system-launched-ephemeral-one-action") failures.push("shared contract does not declare SYSTEM-launched ephemeral bridge provenance");
if (contract.sessionBridgeAcknowledgement !== "interactive-process-execution-report-not-control-plane-verification") failures.push("shared contract overstates Session Bridge acknowledgement trust");
for (const marker of ["SESSION-BRIDGE-SOURCE-ARCHITECTURE", "SESSION-BRIDGE-TARGET-COMPILE", "SESSION-BRIDGE-NATIVE-MATRIX"]) {
  if (!dashboardAudit.includes(marker)) failures.push(`dashboard missing ${marker}`);
}
for (const marker of ["SESSION-BRIDGE-V2-SOURCE", "PIPE-CLIENT-RIGHTS-MINIMAL", "PIPE-SERVER-INSTANCE-CREATION", "SESSION-BRIDGE-PIPE-SQUATTING", "PIPE-PEER-IDENTITY", "SESSION-BRIDGE-AUTHORIZED-PROCESS-PROVENANCE"]) {
  if (!agentAudit.includes(marker)) failures.push(`agent missing ${marker}`);
}
for (const stale of [
  "legacy bridge disabled until per-session capability",
  "v2 does not exist",
  "user bridge owns pipe server",
]) {
  if (dashboardReport.toLowerCase().includes(stale) || agentReport.toLowerCase().includes(stale)) failures.push(`stale current-candidate claim: ${stale}`);
}
if (!agentAudit.includes('"not-run", "STATIC"') || !agentAudit.includes("SESSION-BRIDGE-V2-DEPLOYMENT-WIRING")) {
  failures.push("agent must distinguish source presence from disabled deployment wiring");
}
const report = {
  schemaVersion: "5.0",
  control: "CROSS-COMPONENT-QUALIFICATION-CONSISTENCY",
  evidenceClass: "STATIC",
  status: failures.length ? "fail" : "pass",
  dashboardRoot,
  agentRoot,
  failures,
};
console.log(JSON.stringify(report, null, 2));
process.exitCode = failures.length ? 2 : 0;
