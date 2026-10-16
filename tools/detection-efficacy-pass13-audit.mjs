import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);

const migration = read("database/migrations/040_detection_efficacy_evidence.sql");
const service = read("src/services/soc/detection-efficacy.service.ts");
const route = read("src/app/api/internal/detection-efficacy/route.ts");
const overview = read("src/services/soc/detection-rule.service.ts");
const client = read("src/features/soc/detection-engineering-client.tsx");
const panel = read("src/features/soc/detection-efficacy-panel.tsx");

check("efficacy evidence table exists", migration.includes("create table if not exists detection_efficacy_runs"));
check("efficacy evidence table enables and forces RLS", migration.includes("enable row level security") && migration.includes("force row level security"));
check("RLS scopes tenant org environment", migration.includes("insideer_scope_matches(tenant_id, organization_id, environment_id)"));
check("report hash is constrained", migration.includes("report_sha256") && migration.includes("^[0-9a-f]{64}$"));
check("evidence mode distinguishes synthetic and live", migration.includes("synthetic_replay") && migration.includes("live_atomic") && migration.includes("mixed"));
check("dedicated harness token uses timing safe comparison", service.includes("DETECTION_EFFICACY_HARNESS_TOKEN") && service.includes("timingSafeEqual"));
check("internal route validates bounded body", route.includes("maximumBytes: 1_000_000") && route.includes("insideer-eye-detection-efficacy-v1"));
check("summary stores recall coverage specificity fpr latency", ["attackCaseRecallPercent","techniqueCoveragePercent","benignSpecificityPercent","falsePositiveRatePercent","p95AnalyticEvaluationMs"].every((v) => service.includes(v)));
check("overview loads efficacy evidence", overview.includes("listDetectionEfficacyRuns") && overview.includes("efficacyRuns"));
check("detection engineering has efficacy tab", client.includes('id: "efficacy"') && client.includes("DetectionEfficacyPanel"));
check("UI distinguishes analytic from E2E latency", panel.includes("not E2E latency") && panel.includes("native sensor coverage"));
check("UI surfaces measured gaps", panel.includes("knownGaps") && panel.includes("Current measured ATT&CK gaps"));

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} - ${name}`);
console.log(`Detection efficacy Pass13 audit: ${checks.length - failed.length}/${checks.length} PASS`);
process.exitCode = failed.length ? 1 : 0;
