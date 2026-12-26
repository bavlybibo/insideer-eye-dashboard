import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { agentFleetCapabilityIds, summarizeReportedSensors } from "../../src/features/agents/components/agent-fleet-capabilities.ts";

const read = (path) => fs.readFileSync(path, "utf8");
const css = read("src/styles/design-system.css");
const incident = [
  read("src/features/incidents/components/incident-investigation-room.tsx"),
  read("src/features/incidents/components/incident-detail-workspace.tsx"),
  read("src/features/incidents/components/incident-workbench-rails.tsx"),
  read("src/features/incidents/components/incident-entity-drawer.tsx"),
].join("\n");
const hunt = [
  read("src/features/soc/hunt-workbench.tsx"),
  read("src/features/soc/hunt-result-workspace.tsx"),
  read("src/features/soc/hunt-query-studio.tsx"),
  read("src/app/(platform)/soc/hunting/page.tsx"),
].join("\n");
const graph = [
  read("src/features/soc/soc-entity-graph-workspace.tsx"),
  read("src/features/soc/entity-graph-context-rail.tsx"),
  read("src/components/shared/unified-graph-engine.tsx"),
  read("src/services/soc/entity-graph-builder.ts"),
  read("src/services/soc/entity-graph.service.ts"),
].join("\n");
const agents = [
  read("src/features/agents/components/agent-fleet-field.tsx"),
  read("src/features/agents/components/agent-fleet-experience.tsx"),
  read("src/features/agents/components/agent-fleet-hero.tsx"),
].join("\n");
const exposure = [
  read("src/features/soc/soc-exposure-workspace.tsx"),
  read("src/features/soc/exposure-priority-field.tsx"),
  read("src/features/soc/exposure-remediation-panel.tsx"),
  read("src/features/soc/exposure-selection-panel.tsx"),
].join("\n");

test("1. incident storyline is stable and chronological", () => {
  assert.match(incident, /left\.occurredAt\.localeCompare\(right\.occurredAt\)/);
  assert.match(incident, /storyOrder\[left\.kind\] - storyOrder\[right\.kind\]/);
  assert.match(incident, /left\.id\.localeCompare\(right\.id\)/);
});

test("2. incident observations, evidence, decisions, responses and outcomes remain distinct", () => {
  assert.match(incident, /"observation" \| "evidence" \| "decision" \| "response" \| "verified_outcome"/);
  assert.match(incident, /workspace\?\.decisions\.map/);
  assert.match(incident, /action\.stateHistory\.map/);
});

test("3. incident evidence truth degrades explicitly", () => {
  assert.match(incident, /incident\.evidence\.length === 0 \? "unavailable"/);
  assert.match(incident, /incident\.confidence >= 80 \? "verified" : "warning"/);
  assert.match(incident, /<TruthBar/);
});

test("4. incident closure readiness is evidence-bound and never performs closure", () => {
  for (const label of [
    "Evidence attached",
    "Root cause recorded",
    "Containment verified",
    "Response verified",
    "Open actions resolved",
    "Resolution rationale stored",
  ]) {
    assert.match(incident, new RegExp(label));
  }
  assert.match(incident, /This summary never enables closure/);
  assert.doesNotMatch(incident, /fetch\([^)]*close/i);
});

test("5. incident entity pivots preserve origin and hunt window", () => {
  assert.match(incident, /const origin = encodeURIComponent\(`\/incidents\/\$\{incidentId\}`\)/);
  assert.match(incident, /\/soc\/hunting\?entity=.*windowHours=24&origin=/s);
});

test("6. hunting has a dedicated workbench route and workflow", () => {
  assert.match(hunt, /<HuntWorkbench/);
  assert.match(hunt, /Hunt Workbench/);
  assert.match(
    hunt,
    /<strong>Schema<\/strong>.*<strong>Query<\/strong>.*<strong>Result story<\/strong>.*<strong>Raw evidence<\/strong>/s,
  );
});

test("7. hunt story is limited to returned timestamps, coverage, rows and entities", () => {
  assert.match(hunt, /never invents intent or causality/);
  assert.match(hunt, /timestamps\.length/);
  assert.match(hunt, /distinctEntities\.size/);
  assert.match(hunt, /result\.coverage/);
});

test("8. hunt raw evidence remains available", () => {
  assert.match(hunt, /<ForensicDepth open summary="Raw hunt results">/);
  assert.match(hunt, /<DataTable/);
  assert.match(hunt, /result\.rows/);
});

test("9. hunt pivots preserve table and time-window origin", () => {
  assert.match(hunt, /table=\$\{encodeURIComponent\(query\.table\)\}&windowHours=\$\{query\.timeRangeHours\}/);
  for (const field of ["DeviceId", "UserId", "EventId", "RuleId"])
    assert.match(hunt, new RegExp(`field === "${field}"`));
  assert.match(hunt, /\?origin=\$\{origin\}/);
});

test("10. hunt result selection has keyboard fallback", () => {
  assert.match(hunt, /ArrowUp.*ArrowDown.*Home.*End/);
  assert.match(hunt, /event\.preventDefault/);
  assert.match(hunt, /tabIndex=\{0\}/);
});

test("11. entity graph separates risk, criticality and relationship truth", () => {
  assert.match(graph, /Node color = security risk/);
  assert.match(graph, /Criticality = explicit business tier/);
  assert.match(graph, /label="Relationship graph truth"/);
});

test("12. graph edges expose provenance and supporting source references", () => {
  assert.match(graph, /selectedEdge\.evidenceSource/);
  assert.match(graph, /selectedEdge\.eventIds\.join/);
  assert.match(graph, /selectedEdge\.confidence \* 100/);
  assert.match(graph, /<EvidenceProvenance/);
});

test("13. graph builder only emits explicitly supported relationships", () => {
  assert.match(graph, /if \(user && device\) addEdge/);
  assert.match(graph, /if \(device && process\) addEdge/);
  assert.match(graph, /if \(process && file\) addEdge/);
  assert.match(graph, /boundedEdges.*keep\.has\(edge\.source\).*keep\.has\(edge\.target\)/s);
});

test("14. graph scale remains bounded and progressively rendered", () => {
  assert.match(graph, /Math\.min\(context\.maxNodes \?\? 180, 240\)/);
  assert.match(graph, /progressiveNodeIds/);
  assert.match(graph, /input\.maxNodes \* 4/);
});

test("15. graph relationship context has keyboard fallback", () => {
  assert.match(graph, /ArrowUp.*ArrowDown.*Home.*End/);
  assert.match(graph, /setSelectedEdgeId/);
  assert.match(graph, /Select a relationship to inspect why the edge exists/);
});

test("16. fleet truth keeps health, freshness, policy, telemetry and capability separate", () => {
  assert.match(
    agents,
    /Calculated health, sensor truth, policy acknowledgement, telemetry, and capability support remain separate dimensions/,
  );
  assert.match(agents, /Stale heartbeat/);
  assert.match(agents, /Response gaps/);
  assert.match(agents, /telemetryCoveragePercent/);
});

test("17. fleet failure clusters are deterministic and require repetition", () => {
  assert.match(agents, /buildAgentFailureClusters/);
  assert.match(agents, /cluster\.count >= 2/);
  assert.match(agents, /clusters\.sort\(\(left, right\) => right\.count - left\.count \|\| left\.label\.localeCompare/);
});

test("18. fleet capability matrix distinguishes unsupported response", () => {
  const filters = read("src/features/agents/components/agent-fleet-filters.tsx");
  assert.match(filters, /agentFleetCapabilityIds as capabilityIds/);
  assert.match(filters, /capabilityIds\.map/);
  assert.match(agents, /agentFleetCapabilityIds\.map/);
  assert.ok(agentFleetCapabilityIds.includes("safe_commands"));
  assert.ok(agentFleetCapabilityIds.includes("registry_activity"));
  assert.equal(new Set(agentFleetCapabilityIds).size, agentFleetCapabilityIds.length);
  assert.match(agents, /summarizeReportedSensors/);
  const linux = summarizeReportedSensors({ capabilities: ["health"], sensorStates: [{ id: "registry_activity", supported: false, state: "not_supported" }] });
  assert.equal(linux.unsupported, 1);
  assert.equal(linux.needsAttention, false);
  assert.equal(linux.commandsAdvertised, false);
  assert.equal(summarizeReportedSensors({ capabilities: ["safe_commands"] }).commandsAdvertised, true);
});

test("19. Agent anatomy and endpoint operations remain distinct pivots", () => {
  assert.match(agents, /Investigate endpoint/);
  assert.match(agents, /href=\{`\/agents\/\$\{encodeURIComponent\(row.id\)\}/);
  assert.match(agents, /Open endpoint operations/);
  assert.match(agents, /\/endpoint-control\?agent=.*origin=/s);
});

test("20. fleet queue supports keyboard movement and canonical no-results state", () => {
  assert.match(agents, /ArrowUp.*ArrowDown.*Home.*End/);
  assert.match(agents, /state=\{data\.agents\.length \? "no-results" : "not-collected"\}/);
  assert.match(agents, /No Agents match these filters/);
});

test("21. exposure explains all existing priority dimensions", () => {
  for (const label of [
    "Applicability",
    "Exploit evidence",
    "Likelihood",
    "Criticality",
    "Reachability",
    "Existing controls",
    "Patch availability",
  ]) {
    assert.match(exposure, new RegExp(`label: "${label}"`));
  }
  assert.match(exposure, /item\.priority\.reasons/);
});

test("22. exposure missing dimensions remain unavailable or uncertain", () => {
  assert.match(exposure, /state: "verified" \| "warning" \| "unavailable"/);
  assert.match(exposure, /\? "unavailable"/);
  assert.match(exposure, /item\.priority\.uncertainty\.map/);
  assert.match(exposure, /No applicable exposure evidence/);
  assert.match(exposure, /Do not interpret this as zero exposure/);
});

test("23. exposure ranking and remediation actions remain backend-owned", () => {
  assert.match(exposure, /workspace\.backlog\[0\]/);
  assert.match(exposure, /selected\.priority\.score/);
  for (const action of ["update_governance", "create_campaign", "verify", "reopen", "defer", "risk_acceptance"]) {
    assert.match(exposure, new RegExp(`objectiveAction\\("${action}"`));
  }
});

test("24. exposure links only real affected Agent identifiers with origin", () => {
  assert.match(exposure, /item\.affectedAgentIds\.map/);
  assert.match(exposure, /\/agents\/\$\{encodeURIComponent\(agentId\)\}\?origin=/);
  assert.doesNotMatch(exposure, /fabricat|synthetic rank/i);
});

test("25. Wave 2 layouts respond without hiding truth or decision surfaces", () => {
  assert.match(css, /@media\s*\(max-width:\s*1279px\)[\s\S]*\.hunt-operations-header/);
  assert.match(css, /@media\s*\(max-width:\s*1023px\)[\s\S]*\.incident-storyline-layout/);
  assert.match(css, /@media\s*\(max-width:\s*767px\)[\s\S]*\.agent-failure-clusters/);
  assert.match(css, /@media\s*\(max-width:\s*767px\)[\s\S]*\.exposure-priority-dimensions/);
  assert.match(css, /@media\s*\(max-width:\s*639px\)[\s\S]*\.hunt-contract-lanes/);
  assert.doesNotMatch(css, /hidden[^}]*incident-command-strip/);
});

test("26. reduced-motion and explicit failure-state contracts remain global", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /animation-duration:\s*0?\.001ms/);
  assert.match(incident + hunt + graph + agents + exposure, /unavailable/);
  assert.match(hunt + exposure, /DataState/);
});
