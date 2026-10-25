import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { unexpectedAgentSources } from "./lib/network-source-boundary.mjs";

const root = process.cwd();
const failures = []; let passed = 0;
const check = (label, condition, detail = "") => { if (condition) { passed++; console.log(`PASS  ${label}`); } else { failures.push(`${label}${detail ? ` — ${detail}` : ""}`); console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`); } };
const exists = async (rel) => { try { await stat(path.join(root, rel)); return true; } catch { return false; } };
const read = (rel) => readFile(path.join(root, rel), "utf8");
async function walk(dir) { const out=[]; for (const e of await readdir(dir,{withFileTypes:true})) { if (["node_modules",".next"].includes(e.name)) continue; const p=path.join(dir,e.name); if(e.isDirectory()) out.push(...await walk(p)); else out.push(p); } return out; }

const pkg = JSON.parse(await read("package.json"));
const contract = JSON.parse(await read("contracts/agent/dashboard-agent-contract.json"));
const compatibility = JSON.parse(await read("contracts/agent/compatibility.json"));
const docs = await read("docs/AGENT-CONTROL-PLANE-INTEGRATION.md");
const liveDocs = await read("docs/LIVE-NATIVE-AGENT.md");
const staticValidation = await read("scripts/static-validation.mjs");
const productionFoundation = await read("scripts/production-foundation-audit.mjs");

check("A1 release identity", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("native-agent source tree is absent", !(await exists("native-agent")));
for (const file of ["BUILD-NATIVE-AGENT.ps1","CONNECT-NATIVE-AGENT.ps1","SETUP-NATIVE-AGENT.ps1"]) check(`embedded Agent launcher removed: ${file}`, !(await exists(file)));
check("Agent contract manifest declares external boundary", contract.boundary === "external-agent" && contract.embeddedAgentSource === false && contract.contract === "agent-control-v1");
check("Agent contract manifest tracks current external baseline", contract.currentExternalAgentBaseline === "0.20.0-beta.5");
check("Agent authorization is capability-led", contract.authorizationModel === "capability-negotiated" && contract.versionGrantsCapabilities === false);
check("contract manifest publishes only Dashboard API routes", Array.isArray(contract.agentApiRoutes) && contract.agentApiRoutes.length >= 20 && contract.agentApiRoutes.every((route) => route.startsWith("/api/agent/v1/")));
for (const route of contract.agentApiRoutes) {
  const rel = route.replace(/^\/api\//, "src/app/api/");
  check(`contract route exists: ${route}`, await exists(path.join(rel, "route.ts")));
}
check("legacy compatibility is contract-only", compatibility.agents.some((agent) => agent.version === "0.9.1" && agent.status === "legacy-contract-regression-only"));
check("current Agent compatibility is explicit", compatibility.agents.some((agent) => agent.version === "0.20.0-beta.5" && agent.status === "current-external-baseline"));
check("previous Agent baseline remains explicitly supported", compatibility.agents.some((agent) => agent.version === "0.19.1-beta.1" && agent.status === "supported-previous-baseline"));
check("active docs describe separate Agent product", docs.includes("separate Agent product") && liveDocs.includes("separate Agent product"));
check("static validation rejects embedded Agent implementation", staticValidation.includes("must not bundle external Agent implementation"));
check("production audit validates external contract boundary", productionFoundation.includes("External Agent contract boundary"));

const allFiles = await walk(root);
const forbiddenSource = unexpectedAgentSources(root, allFiles);
check("Dashboard contains no Rust/Cargo Agent implementation", forbiddenSource.length === 0, forbiddenSource.map((f)=>path.relative(root,f)).join(", "));
const forbiddenBinaries = allFiles.filter((file) => /\.(msi|exe)$/i.test(file));
check("Dashboard contains no Agent Windows binaries/installers", forbiddenBinaries.length === 0, forbiddenBinaries.map((f)=>path.relative(root,f)).join(", "));

if (failures.length) { console.error(`\nA1 Agent boundary audit failed (${failures.length}):\n- ${failures.join("\n- ")}`); process.exit(1); }
console.log(`\n${passed}/${passed} A1 external Agent boundary checks passed.`);
