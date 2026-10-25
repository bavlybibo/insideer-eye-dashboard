#!/usr/bin/env node
import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { mkdir, readFile, writeFile, chmod, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const EVIDENCE_ROOT = join(repo, 'qualification', 'evidence', 'fleet-lab');
const AUTHORITY_VERSION = '1.5';
const AUTHORITY_SHA256 = 'ab068641d2e107999881bd08e6787dad75042187ce0fd5bc74679eb909076c46';

function args(argv = process.argv.slice(2)) {
  const result = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) { result._.push(token); continue; }
    const [rawKey, inline] = token.slice(2).split('=', 2);
    const key = rawKey.replaceAll('-', '_');
    if (inline !== undefined) result[key] = inline;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) result[key] = argv[++i];
    else result[key] = true;
  }
  return result;
}

function int(value, fallback, min, max) {
  const n = Number(value ?? fallback);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Expected integer ${min}..${max}, received ${value}`);
  return n;
}
function num(value, fallback, min, max) {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Expected number ${min}..${max}, received ${value}`);
  return n;
}
function text(value, fallback) { return String(value ?? fallback ?? '').trim(); }
function nowIso() { return new Date().toISOString(); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function runId(value) {
  const proposed = text(value, `fleet-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{5,80}$/.test(proposed)) throw new Error('runId must be 6-81 safe characters.');
  return proposed;
}
function scopeFrom(a) {
  const scope = {
    tenantId: text(a.tenant, process.env.FLEET_LAB_TENANT_ID ?? 'fleet_lab_tenant'),
    organizationId: text(a.organization, process.env.FLEET_LAB_ORGANIZATION_ID ?? 'fleet_lab_org'),
    environmentId: text(a.environment, process.env.FLEET_LAB_ENVIRONMENT_ID ?? 'fleet_lab_env'),
  };
  for (const value of Object.values(scope)) if (!value.startsWith('fleet_lab_')) throw new Error('Fleet lab scope IDs must start with fleet_lab_.');
  return scope;
}
function evidenceDir(id) { return join(EVIDENCE_ROOT, id); }
async function jsonWrite(path, value) { await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(value, null, 2) + '\n', 'utf8'); }
async function jsonRead(path) { return JSON.parse(await readFile(path, 'utf8')); }
function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index]);
}
function requireLabDb() {
  const url = process.env.FLEET_LAB_DATABASE_URL?.trim();
  if (!url) throw new Error('FLEET_LAB_DATABASE_URL is required. Never point Fleet Lab at production.');
  if (process.env.FLEET_LAB_NON_PROD_CONFIRM !== 'FLEET-LAB-ONLY') throw new Error('Set FLEET_LAB_NON_PROD_CONFIRM=FLEET-LAB-ONLY after confirming this is an isolated non-production database.');
  return url;
}
function sqlClient() { return postgres(requireLabDb(), { max: 10, idle_timeout: 10, connect_timeout: 10 }); }
async function setScope(tx, scope) {
  await tx`select set_config('app.tenant_id', ${scope.tenantId}, true), set_config('app.organization_id', ${scope.organizationId}, true), set_config('app.environment_id', ${scope.environmentId}, true)`;
}
function opaqueSecret(secret) {
  const salt = randomBytes(16);
  const digest = scryptSync(secret, salt, 64);
  return `scrypt$${salt.toString('base64url')}$${digest.toString('base64url')}`;
}
function agentIds(id, index) {
  const suffix = String(index + 1).padStart(4, '0');
  const compact = sha256(`${id}:${index}`).slice(0, 16);
  return {
    agentId: `fleet_agent_${compact}_${suffix}`,
    deviceId: `fleet_device_${compact}_${suffix}`,
    enrollmentId: `fleet_enroll_${compact}_${suffix}`,
    credentialId: `fleet_cred_${compact}_${suffix}`,
    keyId: `key${sha256(`${id}:key:${index}`).slice(0, 24)}`,
  };
}
function virtualIp(index) {
  const n = index + 1;
  return `10.${64 + Math.floor(n / 65025)}.${Math.floor(n / 255) % 255}.${(n % 254) + 1}`;
}
function capabilities() { return ['health', 'process_activity', 'data_movement', 'network_attribution', 'safe_commands']; }
function sensorStates() { return capabilities().map((id) => ({ id, state: 'active', supported: true })); }
function updateRingFor(index, count) {
  const fraction = index / Math.max(1, count);
  if (fraction < 0.05) return 'canary';
  if (fraction < 0.20) return 'pilot';
  if (fraction < 0.60) return 'broad';
  return 'stable';
}

async function seed(a) {
  const id = runId(a.run_id);
  const count = int(a.count, 100, 1, 2000);
  const scope = scopeFrom(a);
  const sql = sqlClient();
  const startedAt = nowIso();
  const dir = evidenceDir(id);
  if (existsSync(join(dir, 'seed-result.json'))) throw new Error(`Run ${id} is already seeded. Use a new Run ID; qualification evidence is immutable.`);
  const secrets = [];
  const publicAgents = [];
  try {
    const dbMeta = await sql`select current_database() as db, current_user as usr`;
    await sql.begin(async (tx) => {
      await setScope(tx, scope);
      for (let i = 0; i < count; i += 1) {
        const ids = agentIds(id, i);
        const secret = randomBytes(32).toString('base64url');
        const credential = `ie_agent_${ids.keyId}.${secret}`;
        const secretHash = opaqueSecret(secret);
        const secretPrefix = `ie_agent_${ids.keyId}.${secret.slice(0, 6)}`;
        const timestamp = nowIso();
        const ring = updateRingFor(i, count);
        const agentRecord = {
          ...scope, id: ids.agentId, deviceId: ids.deviceId, enrollmentId: ids.enrollmentId,
          hostname: `fleet-${String(i + 1).padStart(4, '0')}`, os: 'windows', architecture: 'x64', channel: 'stable',
          version: '0.20.0-beta.3', latestVersion: '0.20.0-beta.3', status: 'healthy', enabled: true, healthScore: 100,
          firstConnectedAt: timestamp, policyId: 'policy_fleet_lab', policyVersion: '1', policyState: 'acknowledged',
          telemetryState: 'not_available', queuedTelemetryEvents: 0, departmentId: 'fleet-lab', departmentName: 'Fleet Lab',
          siteId: 'fleet-lab', siteName: 'Fleet Lab', owner: 'qualification', installationSource: 'api',
          capabilities: capabilities(), sensorStates: sensorStates(), integrityState: 'verified', createdAt: timestamp, updatedAt: timestamp,
        };
        const enrollmentRecord = { ...scope, id: ids.enrollmentId, state: 'connected', hostname: agentRecord.hostname, os: 'windows', architecture: 'x64', channel: 'stable', policyId: 'policy_fleet_lab', departmentId: 'fleet-lab', siteId: 'fleet-lab', enrollmentMethod: 'fleet_lab_fixture', requestedBy: 'fleet-lab', reason: `Fleet lab ${id}`, createdAt: timestamp, updatedAt: timestamp };
        await tx`
          insert into agent_enrollments (id,tenant_id,organization_id,environment_id,state,hostname,os,architecture,channel,policy_id,department_id,site_id,enrollment_method,token_hash,token_prefix,expires_at,consumed_at,requested_by,reason,idempotency_key,audit_reference,last_transition_at,record,created_at,updated_at)
          values (${ids.enrollmentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},'connected',${agentRecord.hostname},'windows','x64','stable','policy_fleet_lab','fleet-lab','fleet-lab','fleet_lab_fixture',${sha256(`token:${id}:${i}`)},'fleet_lab',now()+interval '7 days',now(),'fleet-lab',${`Fleet lab ${id}`},${`fleet-lab-enroll-${id}-${i}`},${`AUD_FLEET_${id}_${i}`},now(),${tx.json(enrollmentRecord)},now(),now())
          on conflict (tenant_id,id) do nothing`;
        await tx`
          insert into managed_agents (id,device_id,enrollment_id,tenant_id,organization_id,environment_id,hostname,os,architecture,channel,version,latest_version,status,health_score,first_connected_at,last_heartbeat_at,last_event_at,policy_id,policy_version,policy_state,telemetry_state,queued_telemetry_events,department_id,department_name,site_id,site_name,owner,installation_source,capabilities,sensor_states,integrity_state,last_error,record,created_at,updated_at)
          values (${ids.agentId},${ids.deviceId},${ids.enrollmentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${agentRecord.hostname},'windows','x64','stable','0.20.0-beta.3','0.20.0-beta.3','healthy',100,now(),null,null,'policy_fleet_lab','1','acknowledged','not_available',0,'fleet-lab','Fleet Lab','fleet-lab','Fleet Lab','qualification','api',${tx.json(capabilities())},${tx.json(sensorStates())},'verified',null,${tx.json(agentRecord)},now(),now())
          on conflict (tenant_id,id) do update set record=excluded.record,updated_at=now()`;
        await tx`
          insert into agent_credentials (id,agent_id,tenant_id,organization_id,environment_id,key_id,secret_hash,secret_prefix,issued_at,expires_at,last_used_at,revoked_at,rotation_number,record)
          values (${ids.credentialId},${ids.agentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${ids.keyId},${secretHash},${secretPrefix},now(),now()+interval '7 days',null,null,0,${tx.json({ ...scope, id: ids.credentialId, agentId: ids.agentId, keyId: ids.keyId, secretHash, secretPrefix, issuedAt: timestamp, expiresAt: new Date(Date.now()+7*86400_000).toISOString(), lastUsedAt: null, revokedAt: null, rotationNumber: 0 })})
          on conflict (id) do nothing`;
        await tx`
          insert into agent_update_ring_assignments (tenant_id,organization_id,environment_id,agent_id,device_id,desired_ring,target_version,state,assigned_by,assigned_at,updated_at,record)
          values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${ids.agentId},${ids.deviceId},${ring},'0.20.0-beta.3','planned','fleet-lab',now(),now(),${tx.json({ agentId: ids.agentId, deviceId: ids.deviceId, desiredRing: ring, targetVersion: '0.20.0-beta.3', assignedBy: 'fleet-lab', assignedAt: timestamp })})
          on conflict (tenant_id,agent_id) do update set desired_ring=excluded.desired_ring,target_version=excluded.target_version,state='planned',updated_at=now(),record=excluded.record`;
        {
          const ticketId = `fleet_ticket_${sha256(`${id}:ticket:${i}`).slice(0, 20)}`;
          const ticketRecord = { ...scope, id: ticketId, agentId: ids.agentId, deviceId: ids.deviceId, category: 'fleet_lab', title: `Fleet lab delta seed ${i+1}`, state: 'open', priority: 'normal', owner: 'Fleet Lab', assignedTeam: 'it_service_desk', firstResponseDueAt: new Date(Date.now()+4*3600_000).toISOString(), resolutionDueAt: new Date(Date.now()+2*86400_000).toISOString(), slaPausedSeconds: 0, reopenCount: 0, unreadMessages: 0, requiresEmployeeAction: false, createdAt: timestamp, updatedAt: timestamp };
          await tx`
            insert into support_tickets (id,tenant_id,organization_id,environment_id,agent_id,device_id,category,title,state,priority,owner,assigned_team,first_response_due_at,resolution_due_at,sla_paused_seconds,reopen_count,unread_messages,requires_employee_action,record,created_at,updated_at)
            values (${ticketId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${ids.agentId},${ids.deviceId},'fleet_lab',${ticketRecord.title},'open','normal','Fleet Lab','it_service_desk',now()+interval '4 hours',now()+interval '2 days',0,0,0,false,${tx.json(ticketRecord)},now(),now())
            on conflict (id) do nothing`;
        }
        const fp1 = sha256(`fleet-cert-v1:${id}:${i}`);
        const fp2 = sha256(`fleet-cert-v2:${id}:${i}`);
        const certId = `agent_device_cred_${sha256(`${id}:cert1:${i}`).slice(0, 32)}`;
        await tx`
          insert into agent_device_credentials (id,agent_id,device_id,tenant_id,organization_id,environment_id,fingerprint_sha256,certificate_serial,status,issued_at,expires_at,protocol_capabilities,record)
          values (${certId},${ids.agentId},${ids.deviceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${fp1},${`FLEET-${i+1}-A`},'active',now(),now()+interval '7 days',array['agent-api-v1'],${tx.json({ id: certId, agentId: ids.agentId, deviceId: ids.deviceId, ...scope, fingerprintSha256: fp1, certificateSerial: `FLEET-${i+1}-A`, status: 'active', issuedAt: timestamp, expiresAt: new Date(Date.now()+7*86400_000).toISOString(), protocolCapabilities: ['agent-api-v1'] })})
          on conflict (id) do nothing`;
        secrets.push({ index: i, agentId: ids.agentId, deviceId: ids.deviceId, credential, bearerKeyId: ids.keyId, fingerprintV1: fp1, fingerprintV2: fp2, serialV1: `FLEET-${i+1}-A`, serialV2: `FLEET-${i+1}-B`, virtualIp: virtualIp(i) });
        publicAgents.push({ index: i, agentId: ids.agentId, deviceId: ids.deviceId, hostname: agentRecord.hostname, bearerKeyId: ids.keyId, bearerPrefix: `ie_agent_${ids.keyId}.<redacted>`, fingerprintV1: fp1, fingerprintV2: fp2, serialV1: `FLEET-${i+1}-A`, serialV2: `FLEET-${i+1}-B`, virtualIp: virtualIp(i), desiredRing: ring });
      }
    });
    await mkdir(dir, { recursive: true });
    const manifest = { schemaVersion: 'insideer-eye-fleet-lab-manifest-v1', runId: id, scope, count, startedAt, database: dbMeta[0], authorityVersion: AUTHORITY_VERSION, authorityBundleSha256: AUTHORITY_SHA256, agents: publicAgents };
    await jsonWrite(join(dir, 'fleet-manifest.json'), manifest);
    const secretsPath = join(dir, 'fleet-secrets.json');
    await jsonWrite(secretsPath, { schemaVersion: 'insideer-eye-fleet-lab-secrets-v1', runId: id, scope, agents: secrets });
    try { await chmod(secretsPath, 0o600); } catch {}
    await jsonWrite(join(dir, 'seed-result.json'), { schemaVersion: 'insideer-eye-fleet-lab-seed-v1', runId: id, status: 'PASS', count, scope, startedAt, endedAt: nowIso(), note: 'Synthetic fleet fixture created in explicit non-production database. fleet-secrets.json must not be archived or committed.' });
    console.log(JSON.stringify({ runId: id, count, evidenceDirectory: dir, manifest: join(dir, 'fleet-manifest.json'), secrets: secretsPath }, null, 2));
  } finally { await sql.end({ timeout: 2 }); }
}

function headersFor(agent, correlationId, requestId, authMode, proxySecret) {
  const h = { 'accept': 'application/json', 'content-type': 'application/json', 'x-agent-id': agent.agentId, 'x-correlation-id': correlationId, 'x-request-id': requestId };
  if (proxySecret) { h['x-insideer-proxy-secret'] = proxySecret; h['x-forwarded-for'] = agent.virtualIp; }
  if (authMode === 'mtls-proxy') {
    h['x-insideer-mtls-verified'] = 'success'; h['x-insideer-client-cert-fingerprint'] = agent.activeFingerprint ?? agent.fingerprintV1; h['x-insideer-client-cert-serial'] = agent.activeSerial ?? agent.serialV1;
    h['x-agent-device-id'] = agent.deviceId; h['x-agent-tenant-id'] = agent.scope.tenantId; h['x-agent-environment-id'] = agent.scope.environmentId;
  } else h.authorization = `Bearer ${agent.credential}`;
  return h;
}

async function requestJson({ baseUrl, path, method = 'GET', headers, body, timeoutMs = 10000, retries = 2, retryBaseMs = 150 }) {
  let attempt = 0; let lastError;
  while (attempt <= retries) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs); const started = performance.now();
    try {
      const response = await fetch(new URL(path, baseUrl), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
      const textBody = await response.text(); let parsed = null; try { parsed = textBody ? JSON.parse(textBody) : null; } catch { parsed = { raw: textBody.slice(0, 2000) }; }
      const latencyMs = performance.now() - started;
      if ((response.status >= 500 || response.status === 429) && attempt < retries) {
        const retryAfter = Number(response.headers.get('retry-after')); const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : retryBaseMs * (2 ** attempt) + Math.random() * retryBaseMs;
        await new Promise((r) => setTimeout(r, backoff)); attempt += 1; continue;
      }
      return { ok: response.ok, status: response.status, data: parsed?.data, error: parsed?.error, meta: parsed?.meta, latencyMs, attempts: attempt + 1 };
    } catch (error) {
      lastError = error;
      if (attempt >= retries) return { ok: false, status: 0, error: { code: 'NETWORK_ERROR', message: String(error) }, latencyMs: performance.now() - started, attempts: attempt + 1 };
      await new Promise((r) => setTimeout(r, retryBaseMs * (2 ** attempt) + Math.random() * retryBaseMs)); attempt += 1;
    } finally { clearTimeout(timer); }
  }
  throw lastError;
}

function heartbeat(agent, ring, cycle) {
  const t = nowIso();
  return {
    schemaVersion: '1.0', heartbeatId: `hb_${sha256(`${agent.agentId}:${cycle}:${t}`).slice(0, 32)}`, observedAt: t,
    agent: { version: '0.20.0-beta.3', uptimeSeconds: 300 + cycle * 5, restartCount: 0, capabilities: capabilities() },
    resources: { cpuPercent: 0.5 + (agent.index % 20) / 10, memoryBytes: 32_000_000 + agent.index * 1024, adaptiveMode: 'normal', queueUtilizationPercent: agent.index % 7 },
    policy: { id: 'policy_fleet_lab', version: '1', state: 'acknowledged' }, telemetry: { queueDepth: agent.index % 4 },
    integrity: { state: 'verified', queueHeadHash: sha256(`queue:${agent.agentId}:${cycle}`) }, clock: { skewSeconds: 0 },
    sensors: [{ id: 'health', state: 'active', lastObservedAt: t }, { id: 'safe_commands', state: 'active', lastObservedAt: t }],
    enterprise: { healthScore: 100, healthState: 'healthy', performanceState: 'healthy', tamperState: 'verified', updateRing: ring, updateState: 'healthy', transportState: 'ready', deploymentState: 'managed_install', hardeningState: 'hardened' },
    lastError: null,
  };
}

function metricBucket() { return { samples: [], success: 0, failure: 0, retries: 0, statuses: {} }; }
function addMetric(bucket, result) { bucket.samples.push(result.latencyMs ?? 0); if (result.ok) bucket.success += 1; else bucket.failure += 1; bucket.retries += Math.max(0, (result.attempts ?? 1) - 1); bucket.statuses[String(result.status)] = (bucket.statuses[String(result.status)] ?? 0) + 1; }
function summarize(bucket) { const total = bucket.success + bucket.failure; return { total, success: bucket.success, failure: bucket.failure, successRate: total ? bucket.success / total : 1, retries: bucket.retries, retryRatio: total ? bucket.retries / total : 0, p50Ms: percentile(bucket.samples, 50), p95Ms: percentile(bucket.samples, 95), p99Ms: percentile(bucket.samples, 99), statuses: bucket.statuses }; }

async function seedCommandStorm(sql, scope, agents, perAgent, id, phase) {
  let inserted = 0;
  await sql.begin(async (tx) => {
    await setScope(tx, scope);
    for (const agent of agents) {
      for (let n = 0; n < perAgent; n += 1) {
        const stableKey = `fleet-lab-${id}-${phase}-${agent.agentId}-${n}`;
        const cmdId = `agent_command_${sha256(stableKey).slice(0, 24)}`;
        const timestamp = nowIso();
        const record = { ...scope, id: cmdId, agentId: agent.agentId, commandType: 'run_connection_test', state: 'queued', reason: 'Fleet lab safe command storm qualification.', parameters: {}, requestedBy: 'fleet-lab', approvedBy: 'fleet-lab', idempotencyKey: stableKey, createdAt: timestamp, approvedAt: timestamp, queuedAt: timestamp, expiresAt: new Date(Date.now()+30*60_000).toISOString(), auditReference: `AUD_FLEET_COMMAND_${cmdId}`, version: 1, updatedAt: timestamp };
        const rows = await tx`
          insert into agent_commands (id,agent_id,tenant_id,organization_id,environment_id,command_type,state,reason,parameters,requested_by,approved_by,idempotency_key,created_at,approved_at,queued_at,expires_at,audit_reference,version,record,updated_at)
          values (${cmdId},${agent.agentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},'run_connection_test','queued','Fleet lab safe command storm qualification.',${tx.json({})},'fleet-lab','fleet-lab',${stableKey},${timestamp},${timestamp},${timestamp},${record.expiresAt},${record.auditReference},1,${tx.json(record)},${timestamp})
          on conflict (tenant_id,idempotency_key) do nothing
          returning id`;
        inserted += rows.length;
      }
    }
  });
  return inserted;
}

async function expireDeltaHistory(sql, scope, agents) {
  const staleCursorByAgent = new Map();
  await sql.begin(async (tx) => {
    await setScope(tx, scope);
    for (const agent of agents) {
      // Force one fresh canonical support mutation first. Its trigger advances the
      // durable per-Agent stream head before retained pointers are removed.
      await tx`
        update support_tickets
        set updated_at=now(), record=record || jsonb_build_object('fleetLabDeltaFaultAt', now()::text)
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agent.agentId}`;
      const heads = await tx`
        select high_watermark
        from agent_support_change_heads
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agent.agentId}
        limit 1`;
      const high = Number(heads[0]?.high_watermark ?? 0);
      if (!Number.isSafeInteger(high) || high < 2) throw new Error(`Unable to establish an expirable delta cursor for ${agent.agentId}; high watermark=${high}.`);
      await tx`
        delete from agent_support_changes
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agent.agentId}`;
      staleCursorByAgent.set(agent.agentId, String(high - 1));
    }
  });
  return staleCursorByAgent;
}

async function rotateMtlsIdentities(sql, scope, agents, graceSeconds) {
  const rotatedAt = nowIso();
  await sql.begin(async (tx) => {
    await setScope(tx, scope);
    for (const agent of agents) {
      await tx`
        update agent_device_credentials
        set status='rotated', rotated_at=coalesce(rotated_at,now()),
            grace_until=now()+(${graceSeconds} * interval '1 second'),
            record=record || jsonb_build_object('status','rotated','rotatedAt',coalesce(rotated_at,now())::text,'graceUntil',(now()+(${graceSeconds}*interval '1 second'))::text)
        where agent_id=${agent.agentId}
          and fingerprint_sha256=${agent.fingerprintV1}
          and status in ('active','rotated')`;
      const newId = `agent_device_cred_${sha256(`${agent.agentId}:fleet-cert-v2`).slice(0, 32)}`;
      const record = { id:newId,agentId:agent.agentId,deviceId:agent.deviceId,...scope,fingerprintSha256:agent.fingerprintV2,certificateSerial:agent.serialV2,status:'active',issuedAt:rotatedAt,expiresAt:new Date(Date.now()+7*86400_000).toISOString(),protocolCapabilities:['agent-api-v1'] };
      await tx`
        insert into agent_device_credentials (id,agent_id,device_id,tenant_id,organization_id,environment_id,fingerprint_sha256,certificate_serial,status,issued_at,expires_at,rotated_at,grace_until,revoked_at,protocol_capabilities,record)
        values (${newId},${agent.agentId},${agent.deviceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${agent.fingerprintV2},${agent.serialV2},'active',now(),now()+interval '7 days',null,null,null,array['agent-api-v1'],${tx.json(record)})
        on conflict (fingerprint_sha256) do update set status='active',expires_at=excluded.expires_at,revoked_at=null,record=excluded.record`;
    }
  });
}

async function verifyRingAlignment(sql, scope, agents) {
  if (!agents.length) return { total: 0, aligned: 0, mismatches: [] };
  const ids = agents.map((a) => a.agentId);
  const rows = await sql.begin(async (tx) => {
    await setScope(tx, scope);
    return tx`
      select a.id as agent_id, r.desired_ring,
             hb.record #>> '{enterprise,updateRing}' as observed_ring
      from managed_agents a
      join agent_update_ring_assignments r
        on r.tenant_id=a.tenant_id and r.agent_id=a.id
      left join lateral (
        select h.record from agent_heartbeats h
        where h.tenant_id=a.tenant_id and h.organization_id=a.organization_id
          and h.environment_id=a.environment_id and h.agent_id=a.id
        order by h.received_at desc limit 1
      ) hb on true
      where a.tenant_id=${scope.tenantId}
        and a.organization_id=${scope.organizationId}
        and a.environment_id=${scope.environmentId}
        and a.id=any(${ids}::text[])`;
  });
  const mismatches = rows.filter((row) => row.desired_ring !== row.observed_ring).map((row) => ({ agentId: row.agent_id, desiredRing: row.desired_ring, observedRing: row.observed_ring }));
  return { total: rows.length, aligned: rows.length - mismatches.length, mismatches: mismatches.slice(0, 25) };
}

async function runLoad(a) {
  const id = runId(a.run_id);
  const dir = evidenceDir(id);
  const publicManifest = await jsonRead(join(dir, 'fleet-manifest.json'));
  const secretManifest = await jsonRead(join(dir, 'fleet-secrets.json'));
  if (publicManifest.runId !== id || secretManifest.runId !== id) throw new Error('Fleet manifest Run ID mismatch.');
  const requestedClients = int(a.clients, publicManifest.count, 1, publicManifest.count);
  const phase = text(a.phase,requestedClients>=1000?'virtual-1k':'correctness-100');
  const outputPath = join(dir, `run-${phase}-${requestedClients}.json`);
  if (existsSync(outputPath)) throw new Error(`Phase evidence already exists: ${outputPath}. Use a new Run ID; Fleet Lab phase evidence is immutable.`);
  const durationSeconds = int(a.duration_seconds, requestedClients >= 1000 ? 300 : 180, 30, 3600);
  const heartbeatSeconds = num(a.heartbeat_seconds, 5, 4, 300);
  const supportTimeoutSeconds = 5;
  const supportClientTimeoutMs = 15_000;
  const baseUrl = text(a.base_url, process.env.FLEET_LAB_BASE_URL ?? 'http://127.0.0.1:3000');
  const authMode = text(a.auth_mode, process.env.FLEET_LAB_AUTH_MODE ?? 'legacy-bearer');
  if (!['legacy-bearer','mtls-proxy'].includes(authMode)) throw new Error('auth-mode must be legacy-bearer or mtls-proxy');
  const proxySecret = text(a.proxy_secret, process.env.FLEET_LAB_PROXY_SECRET ?? '');
  if (!proxySecret || proxySecret.length < 32) throw new Error('FLEET_LAB_PROXY_SECRET (>=32 chars) is required so virtual clients can present distinct trusted forwarded addresses without weakening production rate guards.');
  const supportEvery = int(a.support_every, 3, 1, 100);
  const commandStormPerAgent = int(a.command_storm_per_agent, requestedClients >= 1000 ? 1 : 3, 0, 20);
  const deltaLossPercent = num(a.delta_loss_percent, 10, 0, 100);
  const disconnectPercent = num(a.disconnect_percent, 20, 0, 100);
  const successThreshold = num(a.success_threshold, 0.99, 0.5, 1);
  const retryRatioMax = num(a.retry_ratio_max, 0.5, 0, 10);
  const sql = sqlClient();
  const scope = publicManifest.scope;
  const selected = secretManifest.agents.slice(0, requestedClients).map((secret, i) => ({
    ...publicManifest.agents[i], ...secret, scope,
    activeFingerprint: secret.fingerprintV1, activeSerial: secret.serialV1,
    cursor: '0', desiredRing: publicManifest.agents[i].desiredRing, ring: 'stable',
    disconnected: false, recoveredAt: null, reconnectEligibleAt: null,
  }));
  const commandTargets = selected.slice(0, Math.max(1, Math.ceil(selected.length * 0.25)));
  const deltaTargets = selected.slice(0, Math.ceil(selected.length * deltaLossPercent / 100));
  const deltaTargetIds = new Set(deltaTargets.map((x) => x.agentId));
  const disconnectTargets = new Set(selected.slice(-Math.ceil(selected.length * disconnectPercent / 100)).map((x) => x.agentId));
  const metrics = { heartbeat: metricBucket(), support: metricBucket(), commands: metricBucket(), commandAck: metricBucket(), commandResult: metricBucket() };
  const events = [];
  let commandInjected = false, deltaExpired = false, disconnected = false, reconnected = false;
  let commandInsertedCount = 0, deltaFaultAtMs = 0, maxCommandQueueDepth = 0;
  const startedAt = nowIso(), startMs = Date.now(), endMs = startMs + durationSeconds * 1000;
  const cycleMs = Math.round(heartbeatSeconds * 1000);
  let cycle = 0;
  try {
    while (Date.now() < endMs) {
      const elapsed = (Date.now() - startMs) / 1000;
      const progress = elapsed / durationSeconds;
      if (!commandInjected && progress >= 0.15 && commandStormPerAgent > 0) {
        commandInsertedCount = await seedCommandStorm(sql, scope, commandTargets, commandStormPerAgent, id, phase);
        commandInjected = true;
        events.push({ type:'command_storm_injected', at:nowIso(), agents:commandTargets.length, perAgent:commandStormPerAgent, inserted:commandInsertedCount });
      }
      if (!disconnected && progress >= 0.30) {
        disconnected = true;
        for (const agent of selected) if (disconnectTargets.has(agent.agentId)) agent.disconnected = true;
        events.push({ type:'disconnect_window_started', at:nowIso(), agents:disconnectTargets.size });
      }
      if (!deltaExpired && progress >= 0.42 && deltaTargets.length) {
        const stale = await expireDeltaHistory(sql, scope, deltaTargets);
        deltaFaultAtMs = Date.now();
        for (const agent of deltaTargets) agent.cursor = stale.get(agent.agentId) ?? agent.cursor;
        deltaExpired = true;
        events.push({ type:'delta_history_expired', at:nowIso(), agents:deltaTargets.length, expectedResetReason:'expired_cursor' });
      }
      if (!reconnected && progress >= 0.50) {
        reconnected = true;
        for (const agent of selected) if (disconnectTargets.has(agent.agentId)) {
          agent.disconnected = false;
          agent.reconnectEligibleAt = Date.now() + Math.floor(Math.random() * 5000);
        }
        events.push({ type:'reconnect_window_started', at:nowIso(), jitterMs:5000 });
      }
      // Desired-state rollout simulation: endpoint-owned deployment config converges
      // ring-by-ring instead of all agents switching simultaneously.
      if (progress >= 0.65) for (const agent of selected) if (agent.desiredRing === 'canary') agent.ring = agent.desiredRing;
      if (progress >= 0.72) for (const agent of selected) if (agent.desiredRing === 'pilot') agent.ring = agent.desiredRing;
      if (progress >= 0.80) for (const agent of selected) if (agent.desiredRing === 'broad') agent.ring = agent.desiredRing;
      if (progress >= 0.88) for (const agent of selected) if (agent.desiredRing === 'stable') agent.ring = agent.desiredRing;

      const tasks = selected.map(async (agent) => {
        if (agent.disconnected || (agent.reconnectEligibleAt && Date.now() < agent.reconnectEligibleAt)) return;
        const correlationId = `corr_${randomUUID().replaceAll('-','')}`;
        const requestId = `req_${randomUUID().replaceAll('-','')}`;
        const headers = headersFor(agent, correlationId, requestId, authMode, proxySecret);
        const hb = heartbeat(agent, agent.ring, cycle);
        const hbResult = await requestJson({ baseUrl, path:'/api/agent/v1/heartbeat', method:'POST', headers, body:hb, timeoutMs:8000, retries:2 });
        addMetric(metrics.heartbeat, hbResult);
        if (hbResult.ok) {
          const receipt = hbResult.data?.receipt;
          if (!receipt || receipt.heartbeatId !== hb.heartbeatId || receipt.correlationId !== correlationId || receipt.authorityVersion !== AUTHORITY_VERSION || receipt.authorityBundleSha256 !== AUTHORITY_SHA256) {
            metrics.heartbeat.failure += 1;
            metrics.heartbeat.success = Math.max(0, metrics.heartbeat.success - 1);
            events.push({ type:'receipt_mismatch', agentId:agent.agentId, at:nowIso() });
          }
          if (agent.reconnectEligibleAt && !agent.recoveredAt) agent.recoveredAt = Date.now();
        }
        if (cycle % supportEvery === 0) {
          const scorr = `corr_${randomUUID().replaceAll('-','')}`;
          const sreq = `req_${randomUUID().replaceAll('-','')}`;
          const sh = { ...headersFor(agent, scorr, sreq, authMode, proxySecret), 'x-realtime-transport':'support-delta-v2' };
          const sr = await requestJson({ baseUrl, path:`/api/agent/v1/support/wait?cursor=${encodeURIComponent(agent.cursor)}&timeoutSeconds=${supportTimeoutSeconds}`, headers:sh, timeoutMs:supportClientTimeoutMs, retries:1 });
          addMetric(metrics.support, sr);
          if (sr.ok && sr.data) {
            if (sr.data.correlationId && sr.data.correlationId !== scorr) {
              metrics.support.failure += 1;
              metrics.support.success = Math.max(0, metrics.support.success - 1);
              events.push({ type:'support_correlation_mismatch',agentId:agent.agentId,at:nowIso() });
            }
            if (sr.data.continuity === 'snapshot_required') {
              const snap = await requestJson({ baseUrl, path:`/api/agent/v1/support/wait?snapshot=1&timeoutSeconds=${supportTimeoutSeconds}`, headers:sh, timeoutMs:supportClientTimeoutMs, retries:1 });
              addMetric(metrics.support, snap);
              if (snap.ok) {
                agent.cursor = String(sr.data.cursor);
                events.push({ type:'snapshot_rebase',agentId:agent.agentId,reason:sr.data.resetReason??'unknown',cursor:agent.cursor,at:nowIso(),atMs:Date.now() });
              }
            } else if (sr.data.cursor !== undefined) agent.cursor = String(sr.data.cursor);
          }
        }
        const cr = await requestJson({ baseUrl, path:'/api/agent/v1/commands?limit=10', headers, timeoutMs:8000, retries:1 });
        addMetric(metrics.commands, cr);
        for (const command of cr.ok && Array.isArray(cr.data?.commands) ? cr.data.commands : []) {
          const observedAt = nowIso();
          const ack = await requestJson({ baseUrl, path:`/api/agent/v1/commands/${encodeURIComponent(command.id)}/ack`, method:'POST', headers, body:{schemaVersion:'1.0',state:'received',observedAt,version:command.version}, timeoutMs:8000,retries:1 });
          addMetric(metrics.commandAck, ack);
          if (!ack.ok) continue;
          const version = ack.data?.version;
          if (!Number.isInteger(version)) continue;
          const finishedAt = nowIso(), integrityHash = sha256(`fleet-result:${id}:${command.id}:${version}`);
          const result = { schemaVersion:'1.0',state:'completed',startedAt:observedAt,finishedAt,summary:'Fleet lab connection test completed.',details:{backendReachable:true,policyReachable:true,telemetryContractReady:true},evidence:{integrityHash,observedAt:finishedAt},receipt:{schemaVersion:'1.0',commandId:command.id,commandType:command.commandType,agentReceivedAt:observedAt,executionStartedAt:observedAt,verificationObservedAt:finishedAt,verificationState:'verified',targetVerified:true,rollbackAvailable:false},version };
          const rr = await requestJson({ baseUrl, path:`/api/agent/v1/commands/${encodeURIComponent(command.id)}/result`, method:'POST', headers, body:result, timeoutMs:8000,retries:1 });
          addMetric(metrics.commandResult, rr);
        }
      });
      await Promise.all(tasks);
      if (commandInjected) {
        const ids = selected.map((agent) => agent.agentId);
        const backlog = await sql.begin(async (tx) => {
          await setScope(tx, scope);
          return tx`select count(*)::int as count from agent_commands where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and agent_id=any(${ids}::text[]) and state in ('queued','delivered','received','running')`;
        });
        maxCommandQueueDepth = Math.max(maxCommandQueueDepth, Number(backlog[0]?.count ?? 0));
      }
      cycle += 1;
      const expectedCycleEnd = startMs + cycle * cycleMs;
      const sleep = Math.max(0, expectedCycleEnd - Date.now());
      if (sleep) await new Promise((r)=>setTimeout(r,sleep));
    }
    const ringAlignment = await verifyRingAlignment(sql, scope, selected);
    const endedAt = nowIso();
    const summaries = Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,summarize(v)]));
    const reconnectLatencies = selected.filter((x)=>x.reconnectEligibleAt && x.recoveredAt).map((x)=>x.recoveredAt-x.reconnectEligibleAt);
    const expiredRebases = new Set(events.filter((e)=>e.type==='snapshot_rebase' && deltaTargetIds.has(e.agentId) && e.reason==='expired_cursor' && e.atMs>=deltaFaultAtMs).map((e)=>e.agentId));
    const correctness = {
      heartbeatSuccess: summaries.heartbeat.successRate >= successThreshold,
      supportSuccess: summaries.support.successRate >= successThreshold,
      receiptBinding: !events.some((e)=>e.type==='receipt_mismatch'),
      supportCorrelation: !events.some((e)=>e.type==='support_correlation_mismatch'),
      expiredCursorRecovery: deltaTargets.length === 0 || expiredRebases.size >= Math.ceil(deltaTargets.length * successThreshold),
      reconnectRecovery: disconnectTargets.size === 0 || reconnectLatencies.length >= Math.ceil(disconnectTargets.size * successThreshold),
      commandStorm: commandInsertedCount === 0 || summaries.commandResult.success >= Math.ceil(commandInsertedCount * successThreshold),
      retryBounded: summaries.heartbeat.retryRatio <= retryRatioMax,
      updateRingConvergence: ringAlignment.total === selected.length && ringAlignment.mismatches.length === 0,
    };
    const verdict = Object.values(correctness).every(Boolean) ? 'PASS' : 'FAIL';
    const output = {
      schemaVersion:'insideer-eye-fleet-lab-run-v2', runId:id,
      phase, status:verdict, authMode,
      proofBoundary:authMode==='mtls-proxy'?'Application consumes trusted-ingress mTLS identity headers. This phase alone does not prove TLS termination capacity or certificate handshake correctness.':'Legacy bearer is allowed only for isolated application/DB scale qualification; it is not production authentication evidence.',
      clientCount:requestedClients,durationSeconds,scope,baseUrl,startedAt,endedAt,
      parameters:{heartbeatSeconds,supportEvery,commandStormPerAgent,deltaLossPercent,disconnectPercent,successThreshold,retryRatioMax},
      metrics:summaries,
      reconnect:{targetCount:disconnectTargets.size,recoveredCount:reconnectLatencies.length,p50Ms:percentile(reconnectLatencies,50),p95Ms:percentile(reconnectLatencies,95),p99Ms:percentile(reconnectLatencies,99)},
      deltaRecovery:{targetCount:deltaTargets.length,expiredCursorRebased:expiredRebases.size},
      updateRing:ringAlignment,
      faults:{commandInjected,commandInsertedCount,maxCommandQueueDepth,deltaExpired,disconnectStarted:disconnected,reconnectStarted:reconnected},
      correctness,events,
    };
    await jsonWrite(outputPath,output);
    console.log(JSON.stringify({status:verdict,evidence:outputPath,metrics:summaries,reconnect:output.reconnect,deltaRecovery:output.deltaRecovery,updateRing:ringAlignment,correctness},null,2));
    if (verdict !== 'PASS') process.exitCode = 2;
  } finally {
    await sql.end({ timeout: 2 });
  }
}

async function observeRealCohort(a) {
  const id=runId(a.run_id), dir=evidenceDir(id);
  const manifest=await jsonRead(join(dir,'fleet-manifest.json'));
  const realEvidencePath=join(dir,'real-agent-cohort.json');
  if(existsSync(realEvidencePath))throw new Error(`Real-Agent cohort evidence already exists for ${id}; use a new Run ID for a new qualification.`);
  const scope=manifest.scope;
  const idsPath=resolve(text(a.agent_ids_file,''));
  if(!idsPath || !existsSync(idsPath))throw new Error('--agent-ids-file must point to a JSON array of enrolled real Agent IDs in the isolated fleet_lab_* scope.');
  const ids=JSON.parse(await readFile(idsPath,'utf8'));
  if(!Array.isArray(ids)||ids.length<1||ids.length>100||ids.some((x)=>typeof x!=='string'||!x.trim()))throw new Error('Real Agent ID file must contain 1..100 non-empty Agent IDs.');
  const durationSeconds=int(a.duration_seconds,60,15,1800);
  const threshold=num(a.success_threshold,0.95,0.5,1);
  const sql=sqlClient();
  const read=async()=>sql.begin(async(tx)=>{
    await setScope(tx,scope);
    return tx`
      select a.id as agent_id, a.hostname, max(h.received_at) as latest_heartbeat,
             (array_agg(h.record #>> '{enterprise,updateRing}' order by h.received_at desc))[1] as observed_ring
      from managed_agents a
      left join agent_heartbeats h
        on h.tenant_id=a.tenant_id and h.organization_id=a.organization_id
       and h.environment_id=a.environment_id and h.agent_id=a.id
      where a.tenant_id=${scope.tenantId} and a.organization_id=${scope.organizationId}
        and a.environment_id=${scope.environmentId} and a.id=any(${ids}::text[])
      group by a.id,a.hostname`;
  });
  const startedAt=nowIso();
  try {
    const before=await read();
    await new Promise((r)=>setTimeout(r,durationSeconds*1000));
    const after=await read();
    const beforeMap=new Map(before.map((r)=>[r.agent_id,r]));
    const samples=ids.map((agentId)=>{
      const b=beforeMap.get(agentId), n=after.find((r)=>r.agent_id===agentId);
      const oldMs=b?.latest_heartbeat?Date.parse(b.latest_heartbeat):0;
      const newMs=n?.latest_heartbeat?Date.parse(n.latest_heartbeat):0;
      return {agentId,hostname:n?.hostname??b?.hostname??null,beforeHeartbeat:b?.latest_heartbeat??null,afterHeartbeat:n?.latest_heartbeat??null,observedRing:n?.observed_ring??null,advanced:newMs>oldMs};
    });
    const advanced=samples.filter((x)=>x.advanced).length;
    const status=advanced>=Math.ceil(ids.length*threshold)?'PASS':'FAIL';
    const record={schemaVersion:'insideer-eye-fleet-real-cohort-v1',runId:id,status,startedAt,endedAt:nowIso(),durationSeconds,agentCount:ids.length,heartbeatAdvanced:advanced,successThreshold:threshold,proofClass:'Native/real Agent observation only when supplied IDs are actual installed Agent instances. This observer does not manufacture Agent traffic.',samples};
    await jsonWrite(realEvidencePath,record);
    console.log(JSON.stringify(record,null,2));
    if(status!=='PASS')process.exitCode=2;
  } finally { await sql.end({timeout:2}); }
}

async function rotateCheck(a) {
  const id = runId(a.run_id), dir=evidenceDir(id);
  const evidencePath=join(dir,'certificate-rotation.json');
  if(existsSync(evidencePath))throw new Error(`Certificate-rotation evidence already exists for ${id}; use a new Run ID for a new qualification.`);
  const pub=await jsonRead(join(dir,'fleet-manifest.json')), sec=await jsonRead(join(dir,'fleet-secrets.json'));
  if (pub.runId !== id || sec.runId !== id) throw new Error('Fleet manifest Run ID mismatch.');
  const baseUrl=text(a.base_url,process.env.FLEET_LAB_BASE_URL??'http://127.0.0.1:3000');
  const proxySecret=text(a.proxy_secret,process.env.FLEET_LAB_PROXY_SECRET??'');
  if(proxySecret.length<32)throw new Error('FLEET_LAB_PROXY_SECRET required');
  const count=int(a.clients,Math.min(50,pub.count),1,pub.count);
  const graceSeconds=int(a.grace_seconds,5,2,60);
  const agents=sec.agents.slice(0,count).map((secret,i)=>({...pub.agents[i],...secret,scope:pub.scope}));
  const sql=sqlClient();
  const startedAt=nowIso();
  try { await rotateMtlsIdentities(sql,pub.scope,agents,graceSeconds); } finally { await sql.end({timeout:2}); }
  const call=(agent,fingerprint,serial)=>requestJson({baseUrl,path:'/api/agent/v1/policy',headers:headersFor({...agent,activeFingerprint:fingerprint,activeSerial:serial},`corr_${randomUUID().replaceAll('-','')}`,`req_${randomUUID().replaceAll('-','')}`,'mtls-proxy',proxySecret),timeoutMs:6000,retries:0});
  const during=await Promise.all(agents.map(async(agent)=>({agent,old:await call(agent,agent.fingerprintV1,agent.serialV1),fresh:await call(agent,agent.fingerprintV2,agent.serialV2)})));
  await new Promise((r)=>setTimeout(r,(graceSeconds*1000)+750));
  const after=await Promise.all(agents.map(async(agent)=>({agent,old:await call(agent,agent.fingerprintV1,agent.serialV1),fresh:await call(agent,agent.fingerprintV2,agent.serialV2)})));
  const samples=agents.map((agent,i)=>({
    agentId:agent.agentId,
    oldDuringStatus:during[i].old.status,newDuringStatus:during[i].fresh.status,
    oldAfterStatus:after[i].old.status,newAfterStatus:after[i].fresh.status,
    pass:during[i].old.ok&&during[i].fresh.ok&&after[i].old.status===401&&after[i].fresh.ok,
  }));
  const status=samples.every((x)=>x.pass)?'PASS':'FAIL';
  const record={schemaVersion:'insideer-eye-fleet-cert-rotation-v2',runId:id,status,clientCount:count,startedAt,endedAt:nowIso(),graceSeconds,proofClass:'Trusted-ingress application identity lifecycle only. Production certificate rotation additionally requires real TLS termination, CA validation, handshake, and ingress capacity evidence.',samples};
  await jsonWrite(evidencePath,record);
  console.log(JSON.stringify(record,null,2));
  if(status!=='PASS')process.exitCode=2;
}

async function postGaEvidence(baseUrl, token, payload) {
  if (!token) return { posted: false, reason: 'GA_HARNESS_TOKEN not configured' };
  const response = await requestJson({
    baseUrl,
    path: '/api/internal/ga/evidence',
    method: 'POST',
    headers: { accept:'application/json','content-type':'application/json',authorization:`Bearer ${token}` },
    body: payload,
    timeoutMs: 10000,
    retries: 1,
  });
  return { posted: response.ok, status: response.status, error: response.error ?? null };
}

async function finalize(a) {
  const id=runId(a.run_id), dir=evidenceDir(id);
  const finalPath=join(dir,'FINAL-VERDICT.json');
  if(existsSync(finalPath))throw new Error(`Final verdict already exists for ${id}; qualification evidence is immutable.`);
  const { readdir }=await import('node:fs/promises');
  const names=await readdir(dir);
  const runFiles=names.filter((name)=>/^run-.+\.json$/.test(name));
  const records=[];
  for(const file of runFiles){
    const record=await jsonRead(join(dir,file));
    if(record.runId===id && record.schemaVersion==='insideer-eye-fleet-lab-run-v2') records.push(record);
  }
  const correctness=records.filter((r)=>r.clientCount>=50&&r.clientCount<=100).sort((x,y)=>y.clientCount-x.clientCount)[0]??null;
  const scale=records.filter((r)=>r.clientCount>=1000).sort((x,y)=>y.clientCount-x.clientCount)[0]??null;
  const restartPath=join(dir,'control-plane-restart.json'), certPath=join(dir,'certificate-rotation.json'), realPath=join(dir,'real-agent-cohort.json');
  const restart=existsSync(restartPath)?await jsonRead(restartPath):null;
  const cert=existsSync(certPath)?await jsonRead(certPath):null;
  const real=existsSync(realPath)?await jsonRead(realPath):null;
  const requirements={
    correctnessCohort:correctness?.status==='PASS'&&correctness.clientCount>=50,
    virtual1k:scale?.status==='PASS'&&scale.clientCount>=1000,
    disconnectReconnect:correctness?.correctness?.reconnectRecovery===true,
    commandStorm:correctness?.correctness?.commandStorm===true,
    expiredDeltaCursor:correctness?.correctness?.expiredCursorRecovery===true,
    updateRingConvergence:correctness?.correctness?.updateRingConvergence===true,
    controlPlaneRestart:restart?.schemaVersion==='insideer-eye-fleet-restart-v1'&&restart?.runId===id&&restart?.status==='PASS'&&restart?.outageObserved===true&&restart?.recoveryObserved===true,
    certificateApplicationRotation:cert?.schemaVersion==='insideer-eye-fleet-cert-rotation-v2'&&cert?.runId===id&&cert?.status==='PASS',
  };
  const verdict=Object.values(requirements).every(Boolean)?'PASS':'INCOMPLETE';
  const productionMtlsIngress = text(a.production_mtls_ingress, 'NOT_PROVEN');
  const final={
    schemaVersion:'insideer-eye-fleet-lab-final-v2',runId:id,verdict,requirements,
    productionMtlsIngress,
    nativeRealAgentCohort:real?.status==='PASS'?'PASS':'NOT_PROVEN',
    finalizedAt:nowIso(),
    rule:'Fleet control-plane PASS requires a 50-100 client correctness cohort, >=1000 virtual-client scale phase, disconnect/reconnect, safe command storm, expired delta cursor authoritative rebase, update-ring convergence, observed control-plane outage and recovery, and trusted-ingress application certificate rotation. Real TLS termination/CA handshake capacity remains a separate production ingress proof unless explicitly supplied.',
  };
  const baseUrl=text(a.base_url,process.env.FLEET_LAB_BASE_URL??'http://127.0.0.1:3000');
  const gaToken=text(a.ga_harness_token,process.env.GA_HARNESS_TOKEN??'');
  const scope=(await jsonRead(join(dir,'fleet-manifest.json'))).scope;
  const gaPosts=[];
  if(correctness){
    gaPosts.push(await postGaEvidence(baseUrl,gaToken,{kind:'drill',scope,actorId:'fleet-lab',drillType:'agent_reconnect',state:correctness.status==='PASS'?'passed':'failed',startedAt:correctness.startedAt,finishedAt:correctness.endedAt,evidence:{runId:id,clientCount:correctness.clientCount,recovered:correctness.reconnect?.recoveredCount??0,target:correctness.reconnect?.targetCount??0,p95ReconnectMs:correctness.reconnect?.p95Ms??0}}));
  }
  if(restart){
    gaPosts.push(await postGaEvidence(baseUrl,gaToken,{kind:'drill',scope,actorId:'fleet-lab',drillType:'console_restart',state:restart.status==='PASS'?'passed':'failed',startedAt:restart.startedAt,finishedAt:restart.endedAt,evidence:{runId:id,outageObserved:Boolean(restart.outageObserved),recoveryObserved:Boolean(restart.recoveryObserved),recoveryMs:Number(restart.recoveryMs??0)}}));
  }
  if(scale){
    gaPosts.push(await postGaEvidence(baseUrl,gaToken,{kind:'scale',scope,actorId:'fleet-lab',state:scale.status==='PASS'?'passed':'failed',durationSeconds:scale.durationSeconds,sampleCount:scale.metrics?.heartbeat?.total??0,failureCount:scale.metrics?.heartbeat?.failure??0,p95HealthMs:Math.round(scale.metrics?.heartbeat?.p95Ms??0),maxQueueDepth:Number(scale.faults?.maxCommandQueueDepth??0),startedAt:scale.startedAt,finishedAt:scale.endedAt,evidence:{runId:id,clientCount:scale.clientCount,phase:scale.phase,retryRatio:Number(scale.metrics?.heartbeat?.retryRatio??0),p99HealthMs:Math.round(scale.metrics?.heartbeat?.p99Ms??0)}}));
  }
  final.gaEvidencePosts=gaPosts;
  await jsonWrite(finalPath,final);
  const manifest=[];
  for(const name of await readdir(dir)){
    if(name==='fleet-secrets.json'||name==='EVIDENCE-SHA256.txt')continue;
    const path=join(dir,name);
    try{const b=await readFile(path);manifest.push(`${sha256(b)}  ${name}`);}catch{}
  }
  await writeFile(join(dir,'EVIDENCE-SHA256.txt'),manifest.sort().join('\n')+'\n','utf8');
  console.log(JSON.stringify(final,null,2));
  if(verdict!=='PASS')process.exitCode=2;
}

async function cleanup(a) {
  const id=runId(a.run_id), dir=evidenceDir(id);
  const manifest=await jsonRead(join(dir,'fleet-manifest.json'));
  if(manifest.runId!==id)throw new Error('Fleet manifest Run ID mismatch.');
  const scope=manifest.scope;
  const agents=manifest.agents.map((x)=>x.agentId);
  const enrollmentIds=manifest.agents.map((x)=>agentIds(id,x.index).enrollmentId);
  const sql=sqlClient();
  try {
    await sql.begin(async(tx)=>{
      await setScope(tx,scope);
      await tx`delete from agent_commands where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from support_tickets where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from agent_device_credentials where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from agent_update_ring_assignments where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from agent_authority_receipts where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from agent_heartbeats where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from agent_credentials where tenant_id=${scope.tenantId} and agent_id=any(${agents}::text[])`;
      await tx`delete from managed_agents where tenant_id=${scope.tenantId} and id=any(${agents}::text[])`;
      await tx`delete from agent_enrollments where tenant_id=${scope.tenantId} and id=any(${enrollmentIds}::text[])`;
    });
  } finally { await sql.end({timeout:2}); }
  if(a.remove_secrets!==false&&a.remove_secrets!=='false')await rm(join(dir,'fleet-secrets.json'),{force:true});
  console.log(JSON.stringify({status:'PASS',runId:id,removedAgents:agents.length,secretsRemoved:!existsSync(join(dir,'fleet-secrets.json'))},null,2));
}

const a=args(); const command=a._[0];
try {
  if(command==='seed') await seed(a);
  else if(command==='run') await runLoad(a);
  else if(command==='observe-real') await observeRealCohort(a);
  else if(command==='cert-rotation') await rotateCheck(a);
  else if(command==='finalize') await finalize(a);
  else if(command==='cleanup') await cleanup(a);
  else { console.error('Usage: node fleet-lab.mjs <seed|run|observe-real|cert-rotation|finalize|cleanup> [options]'); process.exitCode=64; }
} catch (error) { console.error(error?.stack ?? String(error)); process.exitCode=1; }
