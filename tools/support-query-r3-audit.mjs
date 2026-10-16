import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const has = (rel, ...needles) => { const text = read(rel); return needles.every((needle) => text.includes(needle)); };
const check = (name, value) => checks.push({ name, ok: Boolean(value) });
const version = JSON.parse(read("package.json")).version;

check("R3 cumulative release version is current", ["0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(version));
check("Support queue uses dedicated read service", has("src/services/support-query.service.ts", "getSupportQueuePage", "getSupportTicketDetail", "withRlsScope"));
check("Legacy whole-workspace query was removed", !read("src/services/support.service.ts").includes("getSupportWorkspace") && !read("src/services/support-query.service.ts").includes("limit 5000"));
check("Queue uses bounded server page sizes", has("src/persistence/support/row-mappers.ts", "DEFAULT_QUEUE_LIMIT = 50", "MAX_QUEUE_LIMIT = 100") && has("src/services/support-query.shared.ts", "@/persistence/support/row-mappers"));
check("Queue uses stable keyset cursor", has("src/services/support-query.service.ts", "priorityRank", "stateRank", "updated_at <", "t.id <", "limit ${limit + 1}"));
check("Queue filters execute in SQL", has("src/services/support-query.service.ts", "queueFilterSql", "needs_employee", "unread_messages > 0", "remote_support_sessions"));
check("Queue search executes in SQL and includes IAM identity", has("src/services/support-query.service.ts", "websearch_to_tsquery", "u.display_name ilike", "u.email ilike"));
check("Queue item identity is returned by scoped IAM join", has("src/services/support-query.service.ts", "left join iam_users", "identity_name", "identity_email"));
check("Support page no longer loads whole user directory", !read("src/app/(platform)/support/page.tsx").includes("getUserManagementData"));
check("Support page loads queue then one selected detail", has("src/app/(platform)/support/page.tsx", "getSupportQueuePage", "getSupportTicketDetail"));
check("Support GET validates pagination inputs", has("src/app/api/support/route.ts", "supportQueueQuerySchema", "nextCursor", "pageSize"));
check("Ticket detail endpoint is lazy and permission scoped", has("src/app/api/support/tickets/[ticketId]/route.ts", "support.view", "getSupportTicketDetail", "messageCursor"));
check("Conversation history is independently paginated", has("src/services/support-query.service.ts", "getConversationPage", "DEFAULT_MESSAGE_LIMIT", "created_at <"));
check("Conversation UI exposes older-message paging", has("src/features/support/support-conversation.tsx", "Load older messages", "hasOlderMessages"));
check("Queue UI exposes server paging", has("src/features/support/support-ticket-queue.tsx", "Load more requests", "onLoadMore") && !read("src/features/support/support-ticket-queue.tsx").includes("matchesFilter"));
check("Workspace debounces server-side search/filter", has("src/features/support/support-workspace.tsx", "window.setTimeout", "replaceQueue", "queueFilter", "queueQuery"));
check("Mutations refresh only queue/current detail", has("src/features/support/support-workspace.tsx", "refreshCurrent", "replaceQueue", "loadDetail") && !read("src/features/support/support-workspace.tsx").includes("router.refresh"));
check("User 360 support lookup avoids whole workspace", has("src/services/user-360.service.ts", "support-query.service") && !read("src/services/support-query.service.ts").includes("getSupportWorkspace(scope)"));
check("Normalized columns override JSON snapshots on reads", has("src/persistence/support/row-mappers.ts", "state: row.state", "priority: row.priority", "deliveryState: row.delivery_state", "unreadMessages: Number(row.unread_messages)"));
check("Migration 026 adds queue/message keyset indexes", has("database/migrations/026_support_query_pagination.sql", "support_tickets_queue_keyset_idx", "support_messages_ticket_keyset_idx", "remote_support_ticket_active_idx"));
check("Migration 026 adds support search index", has("database/migrations/026_support_query_pagination.sql", "support_tickets_search_fts_idx", "to_tsvector"));
check("R1 and R2 migrations are retained", fs.existsSync(path.join(root, "database/migrations/024_auth_session_freshness.sql")) && fs.existsSync(path.join(root, "database/migrations/025_multitenant_auth_registration_rls.sql")));

const passed = checks.filter((item) => item.ok).length;
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
console.log(`\nR3 Support DB/query refactor + pagination: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
