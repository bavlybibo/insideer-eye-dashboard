import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { unexpectedAgentSources } from "./lib/network-source-boundary.mjs";

const root = process.cwd();
let passed = 0;
const failures = [];
const read = (rel) => readFile(path.join(root, rel), "utf8");
const exists = async (rel) => { try { await stat(path.join(root, rel)); return true; } catch { return false; } };
const check = (label, condition) => { if (condition) { passed++; console.log(`PASS  ${label}`); } else { failures.push(label); console.log(`FAIL  ${label}`); } };

const pkg = JSON.parse(await read("package.json"));
const contract = JSON.parse(await read("contracts/agent/dashboard-agent-contract.json"));
const compatibility = JSON.parse(await read("contracts/agent/compatibility.json"));
const shared = await read("src/services/agent-control-plane/shared.ts");
const drawer = await read("src/features/agents/components/agent-enrollment-drawer.tsx");

check("A4 Dashboard release identity", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("Agent 0.20.0-beta.5 is current external baseline", contract.currentExternalAgentBaseline === "0.20.0-beta.5");
check("Windows deployment contract is signed MSI plus secure installed helper", contract.windowsDeployment === "signed-msi+installed-secure-enrollment-helper");
check("Current Agent baseline remains external", contract.boundary === "external-agent" && contract.embeddedAgentSource === false);
check("Compatibility keeps beta.2 as supported previous baseline", compatibility.agents.some((a) => a.version === "0.20.0-beta.2" && a.status === "supported-previous-baseline"));
check("Compatibility keeps beta.1 as supported previous baseline", compatibility.agents.some((a) => a.version === "0.20.0-beta.1" && a.status === "supported-previous-baseline"));
check("Dashboard command targets installed enrollment helper", shared.includes("ENROLL-WINDOWS-AGENT.ps1"));
check("Dashboard obtains one-time token as SecureString", shared.includes("Read-Host") && shared.includes("-AsSecureString"));
check("Dashboard supplies EnrollmentId to installed helper", shared.includes("-EnrollmentId"));
check("Dashboard supplies token object rather than literal token", shared.includes("-EnrollmentToken $token"));
check("Dashboard supplies authoritative control-plane BaseUrl", shared.includes("-BaseUrl") && shared.includes("agentControlPlaneBaseUrl"));
check("Dashboard requires signed installed Agent", shared.includes("-RequireAuthenticode"));
check("Developer source launcher is not emitted", !shared.includes("START-STANDALONE-AGENT.ps1") && !shared.includes("-Mode Connected"));
check("Enrollment UI instructs signed MSI installation", drawer.includes("installing the signed Agent MSI"));
check("Enrollment UI identifies installed enrollment command", drawer.includes("installed enrollment command"));
check("Enrollment UI retains one-time token warning", drawer.includes("raw token is returned once only"));

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", ".next"].includes(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(abs)); else out.push(abs);
  }
  return out;
}
const files = await walk(root);
check("Dashboard still contains no Rust Agent source", unexpectedAgentSources(root, files).length === 0);
check("Dashboard still contains no Agent MSI or EXE", !files.some((f) => /\.(msi|exe)$/i.test(f)));

if (failures.length) {
  console.error(`\nA4 Windows enrollment audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} A4 Windows enrollment handoff checks passed.`);
