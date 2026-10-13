import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const passes = [];
const check = (name, condition, detail = "") => condition ? passes.push(name) : failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const pkg = JSON.parse(read("package.json"));

function walk(directory) {
  const output = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...walk(full)); else output.push(full);
  }
  return output;
}

check("R11 release identity", ["0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("R11 migration exists", fs.existsSync(path.join(root, "database/migrations/031_persistence_normalization_repository_boundaries.sql")));
const migration = read("database/migrations/031_persistence_normalization_repository_boundaries.sql");
check("support compatibility projection is backfilled", migration.includes("update support_tickets set record = record || jsonb_build_object"));
check("detection compatibility projection is backfilled", migration.includes("update detection_rules set record = record || jsonb_build_object"));
check("incident compatibility projection is backfilled", migration.includes("update insider_incidents set record = record || jsonb_build_object"));
check("support drift guard exists", migration.includes("support_tickets_record_projection_check"));
check("detection drift guard exists", migration.includes("detection_rules_record_projection_check"));
check("incident drift guard exists", migration.includes("insider_incidents_record_projection_check"));

for (const module of [
  "src/repositories/auth/registration-request.repository.ts",
  "src/repositories/support/support-realtime.repository.ts",
  "src/repositories/support/support-ticket.repository.ts",
  "src/repositories/operations/operational-alert.repository.ts",
  "src/repositories/identity-link.repository.ts",
  "src/repositories/soc/incident-context.repository.ts",
  "src/repositories/soc/detection-rule.repository.ts",
  "src/persistence/support/row-mappers.ts",
  "src/persistence/detection/rule-row.ts",
  "src/persistence/incidents/incident-row.ts",
  "src/persistence/identity/identity-link.ts",
]) check(`R11 module exists: ${module}`, fs.existsSync(path.join(root, module)));

const directDbServices = walk(path.join(root, "src/services"))
  .filter((file) => file.endsWith(".ts"))
  .filter((file) => /getPostgresClient|withRlsScope/.test(fs.readFileSync(file, "utf8")));
check("direct Postgres service debt reduced to 48 or fewer", directDbServices.length <= 48, `found ${directDbServices.length}`);

for (const service of [
  "src/services/registration-request.service.ts",
  "src/services/support-realtime.service.ts",
  "src/services/support-ticket-governance.service.ts",
  "src/services/operational-alert.service.ts",
  "src/services/identity-link.service.ts",
  "src/services/soc/incident.service.ts",
  "src/services/soc/detection-rule.service.ts",
]) {
  const text = read(service);
  check(`${service} uses repository boundary`, !/getPostgresClient|withRlsScope|from "postgres"/.test(text));
}

const repositoryFiles = walk(path.join(root, "src/repositories")).filter((file) => file.endsWith(".ts"));
const repositoryServiceImports = repositoryFiles.filter((file) => /from ["']@\/services\//.test(fs.readFileSync(file, "utf8")));
check("repositories do not depend on service layer", repositoryServiceImports.length === 0, repositoryServiceImports.map((file) => path.relative(root, file)).join(", "));

const detectionMapper = read("src/persistence/detection/rule-row.ts");
check("detection row mapper overlays normalized state", detectionMapper.indexOf("...row.record") < detectionMapper.indexOf("state: row.state"));
check("detection row mapper overlays normalized version", detectionMapper.includes("currentVersion: Number(row.current_version)"));
const incidentMapper = read("src/persistence/incidents/incident-row.ts");
check("incident row mapper overlays normalized state", incidentMapper.indexOf("...row.record") < incidentMapper.indexOf("status: row.status"));
check("incident row mapper overlays normalized truth state", incidentMapper.includes("truthState: row.truth_state"));
const supportMapper = read("src/persistence/support/row-mappers.ts");
check("support row mapper overlays normalized ticket state", supportMapper.indexOf("...stored") < supportMapper.indexOf("state: row.state"));
check("support row mapper overlays normalized SLA/assignment", supportMapper.includes("assignedTeam: row.assigned_team") && supportMapper.includes("slaPausedSeconds: Number(row.sla_paused_seconds"));

const detectionService = read("src/services/soc/detection-rule.service.ts");
check("detection service delegates transactions", detectionService.includes("withDetectionRuleTransaction") && !detectionService.includes("select record from detection_rules"));
const supportGovernance = read("src/services/support-ticket-governance.service.ts");
check("support governance delegates locked persistence", supportGovernance.includes("withSupportTicketTransaction") && !supportGovernance.includes("update support_tickets"));
const test = read("tests/unit/r11-persistence-normalization.test.mjs");
check("R11 stale JSON regression tests exist", test.includes("stale compatibility JSON") && test.includes("detectionRuleFromRow") && test.includes("incidentFromRow"));

if (failures.length) {
  console.error(`R11 persistence normalization audit failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`R11 persistence normalization audit passed (${passes.length}/${passes.length}).`);
console.log(`- ${directDbServices.length} services retain direct Postgres access (down from R8 baseline 55)`);
console.log(`- ${repositoryServiceImports.length} repository -> service imports`);
