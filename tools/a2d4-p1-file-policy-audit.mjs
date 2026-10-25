import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const checks = [];
function check(label, condition) {
  checks.push({ label, pass: Boolean(condition) });
  console.log(`${condition ? "PASS" : "FAIL"} ${label}`);
}

const contract = JSON.parse(read("contracts/file-policy-v1.json"));
const migration = read("database/migrations/047_a2d4_p1_file_policy_v1.sql");
const evaluator = read("src/lib/file-policy-evaluator.ts");
const service = read("src/services/file-policy.service.ts");
const workspace = read("src/features/policies/file-policy-workspace.tsx");
const ingestion = read("src/services/insider-risk/ingestion.service.ts");
const receipt = read("src/services/file-policy-receipt.service.ts");

check("contract preserves unsupported FILE_OPEN", contract.truthBoundary.fileOpen === "UNSUPPORTED_P0_PROVIDER");
check("contract preserves correlated copy truth", contract.truthBoundary.fileCopy === "CORRELATED_TRANSFER");
check("unsupported causality cannot be authoritative", contract.conditions.process_file_causality === "UNSUPPORTED");
check("storage is scoped and force-RLS", migration.includes("FORCE ROW LEVEL SECURITY") && migration.includes("insideer_scope_policy"));
check("matches are idempotent by policy revision and event", migration.includes("policy_id, policy_revision, event_id"));
check("condition support classes are explicit", evaluator.includes("SUPPORTED_AUTHORITATIVE") && evaluator.includes("SUPPORTED_CORRELATED") && evaluator.includes("UNSUPPORTED"));
check("impossible enabled policies fail closed", service.includes("Enabled policy contains unsupported conditions"));
check("high-impact actions use typed Agent commands", service.includes("block_file_hash") && service.includes("set_removable_read_only"));
check("telemetry invokes bounded policy evaluation", ingestion.includes("evaluateFilePoliciesForTelemetry"));
check("terminal Agent receipt updates policy verification", receipt.includes("syncFilePolicyCommandReceipt"));
check("workspace exposes readiness impact verification and rollback", ["Readiness & impact", "Verification", "Rollback"].every((value) => workspace.includes(value)));
check("no arbitrary shell or generic script action", !service.includes("command_line") && !service.includes("script_payload") && !service.includes("remote_shell"));

const failed = checks.filter((entry) => !entry.pass);
console.log(`\nA2D4 P1 File Policy audit: ${checks.length - failed.length}/${checks.length} checks passed.`);
if (failed.length) process.exitCode = 1;

