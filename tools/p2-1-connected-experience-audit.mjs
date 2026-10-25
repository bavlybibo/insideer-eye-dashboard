import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
let passed = 0;
const failures = [];
const read = (rel) => readFile(path.join(root, rel), "utf8");
const json = async (rel) => JSON.parse(await read(rel));
const check = (label, condition) => {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`FAIL  ${label}`);
  }
};
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const authority = await json("contracts/agent/authority/contract-authority.json");
const authorityManifest = await json("contracts/agent/authority/manifest.json");
const connected = await json("contracts/agent/authority/connected-experience.json");
const dashboardContract = await json("contracts/agent/dashboard-agent-contract.json");
const compatibility = await json("contracts/agent/compatibility.json");
const config = await read("src/config/connected-experience.ts");
const domain = await read("src/domain/agent-support-delta.ts");
const schema = await read("src/schemas/connected-experience.schema.ts");
const route = await read("src/app/api/agent/v1/support/wait/route.ts");
const heartbeatRoute = await read("src/app/api/agent/v1/heartbeat/route.ts");
const heartbeatService = await read("src/services/agent-control-plane/heartbeat.service.ts");
const sync = await read("src/services/agent-support-sync.service.ts");
const mutations = await read("src/services/support.service.ts");
const request = await read("src/lib/api/request.ts");
const migration = await read("database/migrations/039_agent_support_delta_sync.sql");
const types = await read("src/types/support.ts");

check("Contract Authority advanced to 1.4", authority.authorityVersion === "1.5");
check("Current authority snapshot is named", authority.snapshotId === "insideer-eye-contract-authority-2026-10-a2d6-l1a");
check(
  "Authority manifest is bound to expected bundle",
  authorityManifest.bundleSha256 === "ab068641d2e107999881bd08e6787dad75042187ce0fd5bc74679eb909076c46",
);
check("Connected contract is in authority artifacts", authority.artifacts.includes("connected-experience.json"));
check("Delta is preferred transport", connected.supportSync.preferredTransport === "support-delta-v2");
check("Legacy wait remains fallback", connected.supportSync.fallbackTransport === "support-wait-v1");
check("Cursor is monotonic pointer", connected.supportSync.cursor === "monotonic-decimal-change-pointer");
check(
  "Heartbeat receipt protocol is authority bound",
  connected.heartbeatReceipt.preferredProtocol === "authority-bound-v2" &&
    connected.heartbeatReceipt.compatibleProtocols.includes("authority-bound-v1"),
);
check(
  "Correlation protocol is stable-operation-id-v1",
  connected.requestCorrelation.protocol === "stable-operation-id-v1",
);
check(
  "Full isolation dimensions are declared",
  ["tenantId", "organizationId", "environmentId", "agentId"].every((x) => connected.isolation.dimensions.includes(x)),
);

check(
  "Dashboard contract mirrors Authority 1.5",
  dashboardContract.contractAuthority?.authorityVersion === "1.5" &&
    dashboardContract.contractAuthority?.bundleSha256 === authorityManifest.bundleSha256,
);
check(
  "Dashboard advertises delta with legacy fallback",
  dashboardContract.connectedExperience?.preferredSupportTransport === "support-delta-v2" &&
    dashboardContract.connectedExperience?.fallbackSupportTransport === "support-wait-v1",
);
check(
  "Current Agent baseline advertises RC15 connected semantics",
  compatibility.agents.some(
    (a) => a.version === "0.20.0-beta.5" && a.connectedExperience?.support === "support-delta-v2",
  ),
);
check(
  "Previous Agents retain an explicitly supported transport",
  compatibility.agents
    .filter((a) => a.status?.startsWith("supported-previous"))
    .every((a) => ["support-delta-v2", "support-wait-v1"].includes(a.connectedExperience?.support)),
);

check("Runtime constants pin Authority 1.5", config.includes('CONTRACT_AUTHORITY_VERSION = "1.5"'));
check("Runtime constants pin authority bundle hash", config.includes(authorityManifest.bundleSha256));
check(
  "Runtime constants name both transports",
  config.includes('SUPPORT_DELTA_TRANSPORT = "support-delta-v2"') &&
    config.includes('SUPPORT_LEGACY_TRANSPORT = "support-wait-v1"'),
);
check(
  "Delta type carries authority binding",
  types.includes('authorityVersion: "1.5"') && types.includes("authorityBundleSha256: string"),
);
check(
  "Delta type carries upserts and removals",
  types.includes("upserts:") && types.includes("removals:") && types.includes("remoteSupportSessionIds"),
);
check(
  "Strict receipt schema binds heartbeat, correlation, identity, and expiry",
  schema.includes("receiptId") &&
    schema.includes("heartbeatId") &&
    schema.includes("correlationId") &&
    schema.includes("expiresAt") &&
    schema.includes('z.literal("authority-bound-v2")'),
);
check(
  "Strict delta schema rejects unknown envelope fields",
  schema.includes("agentSupportDeltaEnvelopeSchema") && schema.includes(".strict()"),
);

check("Malformed cursor requires snapshot", domain.includes('resetReason: "malformed_cursor"'));
check("Zero cursor requires initial snapshot", domain.includes('resetReason: "initial_snapshot"'));
check("Future cursor requires snapshot", domain.includes('resetReason: "future_cursor"'));
check("Expired cursor requires snapshot", domain.includes('resetReason: "expired_cursor"'));
check(
  "Poll cadence is adaptively bounded",
  domain.includes("250") && domain.includes("500") && domain.includes("1_000") && domain.includes("2_000"),
);

check("Support route negotiates delta header", route.includes('requestedTransport === "support-delta-v2"'));
check(
  "Support route preserves snapshot/legacy path",
  route.includes("loadAgentSupportSnapshot") && route.includes("waitForLegacyAgentSupport"),
);
check(
  "Support route echoes correlation and request IDs",
  route.includes("correlationId") && route.includes("requestId"),
);
check("Request helper exposes independent Request ID", request.includes("export function getRequestId"));
check(
  "Heartbeat route validates authority receipt",
  heartbeatRoute.includes("controlPlaneHeartbeatReceiptSchema.parse(response.receipt)"),
);
check(
  "Heartbeat route emits receipt protocol header",
  heartbeatRoute.includes('"x-heartbeat-receipt": "authority-bound-v2"'),
);
check(
  "Heartbeat receipt binds current authority",
  heartbeatService.includes("authorityVersion: CONTRACT_AUTHORITY_VERSION") &&
    heartbeatService.includes("authorityBundleSha256: CONTRACT_AUTHORITY_BUNDLE_SHA256"),
);
check("Heartbeat receipt binds logical correlation", heartbeatService.includes("correlationId,"));
check(
  "Heartbeat duplicate path also returns receipt",
  (heartbeatService.match(/receipt: await authorityReceipt/g) ?? []).length >= 2,
);

check(
  "Support sync is isolated from mutation service",
  !mutations.includes("waitForAgentSupport") &&
    !mutations.includes("loadAgentSupport") &&
    sync.includes("waitForAgentSupportDelta"),
);
check(
  "Snapshot queries use full authenticated scope",
  (sync.match(/organization_id=\$\{(?:scope|identity)\.organizationId\}/g) ?? []).length >= 4 &&
    (sync.match(/environment_id=\$\{(?:scope|identity)\.environmentId\}/g) ?? []).length >= 4,
);
check(
  "Delta read computes bounds and changes together",
  sync.includes("retained as") &&
    sync.includes("bounds as") &&
    sync.includes("changes as") &&
    sync.includes("left join changes on true"),
);
check(
  "Delta source hydration is full-scope",
  sync.includes("ticketUpserts.length") &&
    sync.includes("messageUpserts.length") &&
    sync.includes("sessionUpserts.length") &&
    sync.includes("agent_id=${identity.agentId}"),
);
check("Delta compacts to latest entity change", sync.includes("latestEntityChanges") && sync.includes("new Map"));
check(
  "Delta response carries stable correlation",
  sync.includes("correlationId,") && sync.includes("authorityVersion: CONTRACT_AUTHORITY_VERSION"),
);
check(
  "Read path does not prune as a side effect",
  !sync
    .slice(
      sync.indexOf("async function readChangeWindow"),
      sync.indexOf("export async function pruneExpiredAgentSupportChanges"),
    )
    .includes("delete from agent_support_changes"),
);
check(
  "Retention pruning is bounded and SKIP LOCKED",
  sync.includes("for update skip locked") && sync.includes("limit ${Math.min(5_000"),
);

check(
  "Migration creates monotonic identity pointer",
  migration.includes("sequence bigint generated always as identity primary key"),
);
check(
  "Migration stores pointer metadata, not support payload",
  migration.includes("entity_kind text") &&
    migration.includes("entity_id text") &&
    !migration.match(/agent_support_changes[\s\S]{0,650}\brecord jsonb\b/),
);
check("Migration defaults change retention to seven days", migration.includes("interval '7 days'"));
check("Migration enables FORCE RLS", migration.includes("alter table agent_support_changes force row level security"));
check(
  "Migration indexes full scope + Agent + sequence",
  migration.includes("tenant_id, organization_id, environment_id, agent_id, sequence") &&
    migration.includes("agent_support_change_heads") &&
    migration.includes("high_watermark"),
);
check(
  "Migration emits ticket/message/session pointers",
  ["support_tickets", "support_messages", "remote_support_sessions"].every((x) => migration.includes(`on ${x}`)),
);
check(
  "Realtime lookup hardening uses full scope",
  migration.includes(
    "tenant_id=new.tenant_id and organization_id=new.organization_id and environment_id=new.environment_id",
  ),
);

for (const rel of [
  "contracts/agent/heartbeat-authority-receipt.response.json",
  "contracts/agent/support-delta.response.json",
]) {
  const raw = await read(rel);
  check(
    `${rel} is canonical pretty JSON`,
    raw.endsWith("\n") && JSON.stringify(JSON.parse(raw), null, 2) + "\n" === raw,
  );
}
check(
  "Authority manifest entries have correct file hashes",
  await (async () => {
    for (const item of authorityManifest.artifacts) {
      const raw = await read(`contracts/agent/authority/${item.path}`);
      if (sha256(raw) !== item.sha256) return false;
    }
    return true;
  })(),
);

if (failures.length) {
  console.error(
    `\nP2.1 Connected Experience audit failed (${passed} passed / ${failures.length} failed): ${failures.join(", ")}`,
  );
  process.exit(1);
}
console.log(`\n${passed}/${passed} P2.1 Connected Experience checks passed.`);
