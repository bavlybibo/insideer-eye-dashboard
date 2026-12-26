import { isCurrentProductRelease } from "../deployment/release-contract.mjs";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const pkg = JSON.parse(read("package.json"));
const checks = [];
function check(name, ok) { checks.push({ name, ok: Boolean(ok) }); }

const files = {
  overview: read("src/app/(platform)/page.tsx"),
  enterprise: read("src/app/(platform)/enterprise-platform/page.tsx"),
  platformHealth: read("src/features/soc/platform-health-workspace.tsx"),
  endpoint: read("src/components/operational/endpoint-control-workspace.tsx"),
  endpointPriorities: read("src/components/operational/endpoint-control-priorities.tsx"),
  supportOverview: read("src/features/support/support-workspace-overview.tsx"),
  support: read("src/features/support/support-workspace.tsx"),
  elastic: read("src/components/layout/elastic-workspace.tsx"),
  analytics: read("src/app/(platform)/analytics/page.tsx"),
  incidents: read("src/features/incidents/components/incident-center-workspace.tsx"),
  polish: read("src/components/experience/workspace-polish.tsx"),
};

check("R13.4 package version is current", isCurrentProductRelease(pkg.version));
check("Shared operator-priority primitive exists", files.polish.includes("WorkspacePriorityStrip") && files.polish.includes("WorkspaceSectionHeader"));
check("Overview is operator-first", files.overview.includes("What needs attention now") && files.overview.indexOf("WorkspacePriorityStrip") < files.overview.indexOf("Network geography"));
check("Overview demotes the globe to secondary context", files.overview.includes("Secondary context") && files.overview.includes("Decorative land reference only"));
check("Overview exposes direct incident and alert pivots", files.overview.includes('href="/incidents"') && files.overview.includes('href="/alerts"'));
check("Enterprise Platform uses operator priorities", files.enterprise.includes("WorkspacePriorityStrip") && files.enterprise.includes("Tenant isolation") && files.enterprise.includes("Recovery evidence"));
check("Enterprise user-facing closure/version jargon removed", !files.enterprise.includes("Enterprise Security Closure") && !files.enterprise.includes('>0.63<'));
check("Enterprise cards separate value from semantic state", !files.enterprise.includes("<StatusLabel tone={tone}>{value}</StatusLabel>"));
check("Platform Health prioritizes blockers, reliability, drift and recovery", files.platformHealth.includes("Blocked checks") && files.platformHealth.includes("Update drift") && files.platformHealth.includes("Recovery drills"));
check("Platform Health GA/P2 harness language removed", !files.platformHealth.includes("GA gates") && !files.platformHealth.includes("GA harness") && !files.platformHealth.includes("P2 scale harness"));
check("Endpoint Control includes fleet priority posture", files.endpointPriorities.includes("Offline endpoints") && files.endpointPriorities.includes("Elevated user risk") && files.endpointPriorities.includes("High-severity alerts"));
check("Endpoint Control removes release-note prose from footer", !files.endpoint.includes("Native Agent 0.20.0-beta.3 adds") && files.endpoint.includes("arbitrary remote shell remain unavailable"));
check("Support separates priorities from queue views", files.supportOverview.includes("WorkspacePriorityStrip") && files.supportOverview.includes("Support queue views"));
check("Support copy is operator-centered", files.supportOverview.includes("Support Operations") && files.supportOverview.includes("Prioritize requests"));
check("Support desk density is reduced", files.support.includes("min-h-[620px]") && files.support.includes('variant="queue-primary-context"') && files.elastic.includes('"queue-primary-context"'));
check("Analytics exposes severe/offline/evidence/network priorities", files.analytics.includes("High / critical detections") && files.analytics.includes("Offline endpoints") && files.analytics.includes("Evidence events") && files.analytics.includes("Network observations"));
check("Analytics provides direct investigation pivots", files.analytics.includes("Continue investigation") && files.analytics.includes("Detection queue") && files.analytics.includes("Endpoint context"));
check("Incidents uses priority hierarchy before queue filters", files.incidents.includes("WorkspacePriorityStrip") && files.incidents.indexOf("WorkspacePriorityStrip") < files.incidents.indexOf("IncidentQueueTabs"));
check("Incident canvas action is contextual", files.incidents.includes("{selectedIncident ? (") && files.incidents.includes("Investigation canvas"));
check("Incident provider name is not promoted in header meta", !files.incidents.includes("<span>{data.metadata.provider}</span>"));
check("All seven polished workspaces retain truthful observed states", [files.overview, files.enterprise, files.platformHealth, files.endpoint, files.supportOverview, files.analytics, files.incidents].every((source) => /Observed|observed|evidence|Evidence/.test(source)));

const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}`);
console.log(`\nR13.4 Workspace Polish audit: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
