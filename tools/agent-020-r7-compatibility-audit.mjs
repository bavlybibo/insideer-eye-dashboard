import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
const root=process.cwd(); let passed=0; const failures=[];
const read=(rel)=>readFile(path.join(root,rel),"utf8");
const check=(label,cond)=>{if(cond){passed++;console.log(`PASS  ${label}`)}else{failures.push(label);console.log(`FAIL  ${label}`)}};
const pkg=JSON.parse(await read("package.json"));
const manifest=JSON.parse(await read("contracts/agent/dashboard-agent-contract.json"));
const compat=JSON.parse(await read("contracts/agent/compatibility.json"));
const types=await read("src/types/support.ts");
const projection=await read("src/services/agent-support-contract.service.ts");
const service=await read("src/services/support.service.ts");
const syncService=await read("src/services/agent-support-sync.service.ts");
check("A2 Dashboard release identity", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("Agent 0.20 is current external baseline", manifest.currentExternalAgentBaseline === "0.20.0-beta.3");
check("R7 employee support contract is explicit", manifest.supportContract === "employee-support-r7-v2");
check("0.19.1 remains supported previous baseline", compat.agents.some((a)=>a.version==="0.19.1-beta.1" && a.status==="supported-previous-baseline"));
check("Agent support uses explicit employee-safe ticket type", types.includes("export type AgentSupportTicketView") && types.includes('contractVersion: "employee-support-r7-v2"'));

check("Agent support uses explicit employee-safe message type", types.includes("export type AgentSupportMessageView") && syncService.includes("map(supportMessageForAgent)"));
check("message projection excludes tenancy and Agent identity", !projection.includes("tenantId: message.") && !projection.includes("organizationId: message.") && !projection.includes("environmentId: message.") && !projection.includes("agentId: message."));check("support sync reads normalized ticket rows", syncService.includes("tx<TicketRow[]>") && syncService.includes("select * from support_tickets") && !syncService.includes("select record from support_tickets"));
check("support sync projects tickets for Agent", syncService.includes("map(supportTicketForAgent)"));
for(const safe of ["assignedTeam","assigneeName","firstResponseDueAt","resolutionDueAt","resolutionCode","resolutionSummary","reopenCount"]) check(`employee projection includes ${safe}`, projection.includes(`${safe}: ticket.${safe}`));
for(const forbidden of ["assigneeIamUserId","iamUserId","endpointUserKey","escalationReason"]) check(`employee projection excludes ${forbidden}`, !projection.includes(`${forbidden}:`));
check("internal notes are not part of Agent sync type", !types.match(/AgentSupportSync[\\s\\S]{0,500}internalNotes/));
check("Dashboard remains Agent-source-free", !(await read("contracts/agent/dashboard-agent-contract.json")).includes('"embeddedAgentSource": true'));
if(failures.length){console.error(`\\nA2 audit failed: ${failures.join(", ")}`);process.exit(1)}
console.log(`\\n${passed}/${passed} A2 Agent 0.20 R7 compatibility checks passed.`);
