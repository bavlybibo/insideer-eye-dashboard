import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const has = (rel, ...needles) => { const text = read(rel); return needles.every((needle) => text.includes(needle)); };
const check = (name, value) => checks.push({ name, ok: Boolean(value) });
const pkg = JSON.parse(read("package.json"));

check("R7 cumulative release version is current", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("R7 professional service-desk migration exists", fs.existsSync(path.join(root, "database/migrations/030_support_professional_service_desk.sql")));
check("Ticket state contract includes triage and in-progress", has("src/types/support.ts", '"triaged"', '"in_progress"', '"waiting_on_employee"', '"waiting_on_it"'));
check("Ticket model exposes normalized assignment and SLA", has("src/types/support.ts", "assignedTeam", "assigneeIamUserId", "firstResponseDueAt", "resolutionDueAt", "slaPausedSeconds"));
check("Ticket model exposes resolution, reopen and escalation metadata", has("src/types/support.ts", "resolutionCode", "resolutionSummary", "reopenCount", "escalatedAt", "escalationReason"));
check("Support lifecycle helper owns SLA pause/resume semantics", has("src/services/support-ticket-lifecycle.ts", "applySupportSlaTransition", "waiting_on_employee", "slaPausedSeconds", "resolutionDueAt"));
check("SLA queue filters exclude paused cases", has("src/services/support-query.service.ts", 'filter === "sla_risk"', "t.sla_paused_at is null", "sla_paused_at is null"));
check("Needs-IT queue includes professional working states", has("src/services/support-query.service.ts", "'triaged','assigned','in_progress'"));
check("Queue exposes unassigned and SLA-risk filters", has("src/types/support.ts", '"unassigned"', '"sla_risk"') && has("src/features/support/support-ticket-queue.tsx", "Unassigned", "SLA risk"));
check("Queue summary includes assignment and SLA posture", has("src/types/support.ts", "unassignedTickets", "slaAtRisk", "slaBreached") && has("src/features/support/support-workspace-overview.tsx", "Unassigned", "SLA risk"));
check("Assignment API is separately permissioned", has("src/app/api/support/tickets/[ticketId]/assignment/route.ts", 'authorizeApi("support.assign"', "assignSupportTicket"));
check("Internal-note API is separately permissioned", has("src/app/api/support/tickets/[ticketId]/notes/route.ts", 'authorizeApi("support.note"', "addSupportInternalNote"));
check("Lifecycle API uses resolve/escalate permissions", has("src/app/api/support/tickets/[ticketId]/lifecycle/route.ts", '"support.resolve"', '"support.escalate"'));
check("RBAC exposes professional service-desk permissions", has("src/types/auth.ts", '"support.assign"', '"support.note"', '"support.resolve"', '"support.escalate"'));
check("Internal notes use a dedicated table", has("database/migrations/030_support_professional_service_desk.sql", "create table if not exists support_internal_notes", "force row level security"));
check("Internal notes never use employee-visible support_messages", !read("src/services/support-ticket-governance.service.ts").includes("insert into support_messages") && !read("src/repositories/support/support-ticket.repository.ts").includes("insert into support_messages") && has("src/repositories/support/support-ticket.repository.ts", "insert into support_internal_notes"));
check("Internal-note audit intentionally omits note content", has("src/services/support-ticket-governance.service.ts", "noteContentLogged: false", "Content is intentionally excluded from audit and Agent sync"));
check("Ownership and lifecycle history use a dedicated table", has("database/migrations/030_support_professional_service_desk.sql", "create table if not exists support_ticket_history", "Append-only lifecycle and ownership chronology"));
check("History writes are centralized", has("src/services/support-ticket-history.service.ts", "appendSupportTicketHistory", "insert into support_ticket_history"));
check("Message-driven reopen and SLA transitions enter case history", has("src/services/support.service.ts", "Employee reply reopened the support request", "Employee reply resumed the resolution SLA", "First technician response recorded"));
check("Collaboration reads are ticket-scoped", has("src/services/support-ticket-collaboration.ts", "where ticket_id=${ticketId}", "support_internal_notes", "support_ticket_history"));
check("Support detail lazily loads collaboration for one ticket", has("src/services/support-query.service.ts", "getSupportTicketCollaboration", "getSupportTicketDetail"));
check("Assignee selection is restricted to active support roles", has("src/repositories/support/support-ticket.repository.ts", "Selected support assignee is not an active IAM user", "super_admin", "it_admin", "soc_analyst", "it_operator"));
check("Resolve and close refuse active remote sessions", has("src/services/support-ticket-governance.service.ts", "End the attended remote session before resolving or closing this request"));
check("Close requires a resolved ticket", has("src/services/support-ticket-governance.service.ts", "Resolve the support request before closing it"));
check("Employee reply reopens/resumes governed SLA", has("src/services/support.service.ts", "reopenSupportForEmployeeReply", "sla_paused_seconds"));
check("First operator response is recorded", has("src/services/support.service.ts", "markSupportFirstResponse", "first_responded_at"));
check("R7 realtime events contain note/history pointers only", has("database/migrations/030_support_professional_service_desk.sql", "'note.created','ticket.history'", "v_source_id := new.id") && !read("database/migrations/030_support_professional_service_desk.sql").includes("new.body"));
check("R7 rebuilds queue/search indexes for new states and team", has("database/migrations/030_support_professional_service_desk.sql", "drop index if exists support_tickets_queue_keyset_idx", "when 'in_progress' then 4", "coalesce(assigned_team,'')"));
check("Service Desk UI exposes SLA, ownership, lifecycle and private notes", has("src/features/support/support-ticket-service-desk-panel.tsx", "SLA control", "Ownership", "Lifecycle", "Internal notes", "Case history"));
check("Workspace consumes R7 collaboration without full page refresh", has("src/features/support/support-workspace.tsx", "assignTicket", "addInternalNote", "lifecycleAction", "refreshCurrent") && !read("src/features/support/support-workspace.tsx").includes("router.refresh"));
check("Legacy whole-workspace support reader remains removed", !read("src/services/support-query.service.ts").includes("getSupportWorkspace") && !read("src/services/support.service.ts").includes("getSupportWorkspace"));
check("No source consumer imports removed getSupportWorkspace", ![...walk(path.join(root, "src"))].some((file) => read(path.relative(root, file)).includes("getSupportWorkspace")));
check("R1 through R6 audit gates remain wired", ["r1:session-freshness:audit","r2:multitenant-auth:audit","r3:support-query:audit","r4:support-realtime:audit","r5:remote-state-machine:audit","r6:remote-rbac:audit"].every((name) => pkg.scripts[name]));

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}

const passed = checks.filter((item) => item.ok).length;
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
console.log(`\nR7 Professional Support service desk: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
