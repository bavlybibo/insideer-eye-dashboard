import fs from "node:fs/promises";

const checks = [];
const read = (path) => fs.readFile(path, "utf8");
function check(name, condition) {
  checks.push({ name, ok: Boolean(condition) });
  console.log(`${condition ? "PASS" : "FAIL"} ${name}`);
}

const [pkgRaw, migration, route, service, repository, hook, workspace, overview, types] = await Promise.all([
  read("package.json"),
  read("database/migrations/027_support_realtime_event_stream.sql"),
  read("src/app/api/support/events/route.ts"),
  read("src/services/support-realtime.service.ts"),
  read("src/repositories/support/support-realtime.repository.ts"),
  read("src/features/support/use-support-realtime.ts"),
  read("src/features/support/support-workspace.tsx"),
  read("src/features/support/support-workspace-overview.tsx"),
  read("src/types/support.ts"),
]);
const pkg = JSON.parse(pkgRaw);

check("R4 release version is cumulative", ["0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("R4 migration creates a durable replay table", migration.includes("create table if not exists support_realtime_events"));
check("Realtime replay table is FORCE-RLS scoped", migration.includes("alter table support_realtime_events force row level security") && migration.includes("insideer_scope_matches"));
check("Realtime payload stores identifiers rather than support message bodies", migration.includes("ticket_id text") && migration.includes("message_id text") && !migration.includes("body text"));
check("Realtime events have an explicit seven-day expiry", migration.includes("interval '7 days'") && migration.includes("expires_at"));
check("Support ticket writes emit realtime events", migration.includes("support_ticket_realtime_event"));
check("Support messages emit realtime events", migration.includes("support_message_realtime_event"));
check("Message receipts emit realtime events", migration.includes("support_receipt_realtime_event"));
check("Remote support state emits realtime events", migration.includes("remote_support_session_realtime_event"));
check("Remote support audit emits realtime events", migration.includes("remote_support_audit_realtime_event"));
check("High-volume input provider events are excluded from stream fanout", migration.includes("when (new.kind = 'it_action')"));
check("Session update trigger is limited to material authorization/provider changes", migration.includes("old.state is distinct from new.state") && migration.includes("old.pending_request is distinct from new.pending_request"));
check("Realtime service reads strictly after a durable cursor", service.includes("loadSupportRealtimeEvents") && repository.includes("sequence > ${after}::bigint") && repository.includes("order by sequence asc"));
check("Fresh streams start at the current high-watermark", service.includes("pruneAndReadSupportRealtimeCursor") && repository.includes("coalesce(max(sequence), 0)::text"));
check("Expired replay pointers are removed on stream establishment", service.includes("pruneAndReadSupportRealtimeCursor") && repository.includes("delete from support_realtime_events where expires_at <= now()"));
check("SSE route requires support.view authorization", route.includes('authorizeApi("support.view"'));
check("SSE route sends event-stream and disables proxy buffering", route.includes('text/event-stream') && route.includes('x-accel-buffering'));
check("SSE route accepts Last-Event-ID/cursor replay", route.includes('last-event-id') && route.includes('after'));
check("SSE route sends heartbeats and a bounded connection lifetime", route.includes("HEARTBEAT_MS") && route.includes("STREAM_LIFETIME_MS"));
check("SSE route guards disconnect races before enqueue", route.includes("safeEnqueue") && route.includes("cancelled") && route.includes("request.signal.aborted"));
check("Client reconnects with an environment-scoped request", hook.includes('"x-environment-id": environmentId') && hook.includes("after"));
check("Client pauses realtime while the tab is hidden", hook.includes('document.visibilityState === "hidden"') && hook.includes("visibilitychange"));
check("Client preserves the replay cursor across reconnects", hook.includes("cursor.current") && hook.includes('parsed.id'));
check("Workspace refreshes only the queue/detail affected by realtime events", workspace.includes("handleRealtimeEvents") && workspace.includes("event.ticketId === selectedId"));
check("Support UI exposes realtime connection truth", overview.includes("Realtime {realtimeStatus}") && types.includes('SupportRealtimeStatus = "connecting" | "live" | "reconnecting" | "paused"'));

const failed = checks.filter((item) => !item.ok);
console.log(`\nR4 Support realtime: ${checks.length - failed.length}/${checks.length} checks passed.`);
if (failed.length) process.exit(1);
