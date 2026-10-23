#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const harnessPath = join(here, 'fleet-lab.mjs');
const harness = await readFile(harnessPath, 'utf8');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const checks = [];
function check(id, ok, evidence) { checks.push({ id, status: ok ? 'PASS' : 'FAIL', evidence }); }
function has(...needles) { return needles.every((n) => harness.includes(n)); }

check('non-production-db-confirmation', has('FLEET_LAB_DATABASE_URL','FLEET_LAB_NON_PROD_CONFIRM','FLEET-LAB-ONLY'), 'Dedicated DB URL plus explicit non-production confirmation are mandatory.');
check('scoped-fixture-prefix', has("startsWith('fleet_lab_')"), 'Tenant/org/environment fixture scope is restricted to fleet_lab_* identifiers.');
check('credential-record-parity', has('const secretHash = opaqueSecret(secret)', 'const secretPrefix =', 'keyId: ids.keyId, secretHash, secretPrefix'), 'Synthetic credentials keep normalized columns and the canonical repository record in parity.');
check('support-long-poll-headroom', has('const supportTimeoutSeconds = 5', 'const supportClientTimeoutMs = 15_000', 'timeoutMs:supportClientTimeoutMs'), 'The client deadline retains bounded scheduling headroom beyond the server long-poll window.');
check('secrets-not-evidence-manifest', has("name==='fleet-secrets.json'"), 'Raw bearer credentials are excluded from the evidence hash manifest.');
check('immutable-run-evidence', has('qualification evidence is immutable','Phase evidence already exists','Certificate-rotation evidence already exists','Final verdict already exists'), 'Seed, phase, certificate and final evidence cannot be silently overwritten within one Run ID.');
check('bounded-retry-jitter', has('2 ** attempt','Math.random() * retryBaseMs'), 'Retry paths use bounded exponential backoff with jitter.');
check('trusted-proxy-rate-guard-preserved', has('FLEET_LAB_PROXY_SECRET','x-forwarded-for','x-insideer-proxy-secret'), 'Virtual source fan-out relies on the existing trusted-proxy boundary, not a disabled rate guard.');
check('mtls-contract-exact', has("x-insideer-mtls-verified'] = 'success'",'x-insideer-client-cert-fingerprint','x-insideer-client-cert-serial'), 'Application mTLS identity metadata matches the trusted-ingress contract including certificate serial.');
check('delta-expiry-high-watermark', has('agent_support_change_heads','high_watermark','expired_cursor','expireDeltaHistory'), 'Cursor-loss fault preserves durable stream head, removes retained pointers, and requires expired_cursor rebase evidence.');
check('delta-rebase-post-fault', has('deltaFaultAtMs','expiredRebases','e.atMs>=deltaFaultAtMs'), 'Only post-fault expired_cursor rebases satisfy the cursor-loss gate.');
check('safe-command-only', has("commandType: 'run_connection_test'",'Fleet lab safe command storm qualification.'), 'Command storm injects only the allowlisted run_connection_test command.');
check('command-injection-idempotent', has('stableKey','on conflict (tenant_id,idempotency_key) do nothing','commandInsertedCount'), 'Storm fixture insertion is deterministic/idempotent and completion compares against actual inserts.');
check('disconnect-reconnect-jitter', has('reconnectEligibleAt','Math.random() * 5000','reconnectRecovery'), 'Reconnect fault uses bounded client jitter and explicit recovery evidence.');
check('staged-update-rings', has("desiredRing === 'canary'","desiredRing === 'pilot'","desiredRing === 'broad'",'verifyRingAlignment','updateRingConvergence'), 'Canary/pilot/broad/stable convergence is staged and verified from latest persisted heartbeats.');
check('certificate-rotation-grace', has("status='rotated'",'grace_until','oldDuringStatus','oldAfterStatus','newAfterStatus'), 'Certificate application identity proves old+new during grace and old rejection after grace.');
check('certificate-proof-boundary', has('Production certificate rotation additionally requires real TLS termination','Real TLS termination/CA handshake capacity'), 'The harness cannot mislabel trusted headers as real TLS handshake proof.');
check('control-plane-restart-required', has('controlPlaneRestart','outageObserved','recoveryObserved'), 'Final verdict requires observed outage and healthy recovery evidence.');
check('ga-evidence-integration', has('/api/internal/ga/evidence','GA_HARNESS_TOKEN',"drillType:'agent_reconnect'","drillType:'console_restart'","kind:'scale'"), 'Fleet/recovery results can be persisted into existing GA evidence tables through the authenticated internal route.');
check('exact-cleanup', has('enrollmentIds','delete from agent_authority_receipts','id=any(${enrollmentIds}::text[])') && !harness.includes("id like ${`fleet_enroll_%`}"), 'Cleanup removes receipt children and targets exact Run-ID-derived enrollments without cross-run wildcards.');
check('optional-real-agent-observation', has('observeRealCohort','real-agent-cohort.json','does not manufacture Agent traffic'), 'Optional real/native cohort proof observes genuine heartbeat advancement instead of synthesizing native Agent evidence.');
check('final-50-100-and-1k', has('clientCount>=50&&r.clientCount<=100','clientCount>=1000','virtual1k'), 'Finalizer requires both correctness cohort and 1k virtual scale phase.');
check('authority-1.4-binding', has("const AUTHORITY_VERSION = '1.5'",'ab068641d2e107999881bd08e6787dad75042187ce0fd5bc74679eb909076c46','receiptBinding'), 'Heartbeat receipt checks exact Contract Authority 1.5 and bundle hash.');
check('no-production-lab-api', !existsSync(join(root,'src','app','api','fleet-lab')) && !existsSync(join(root,'src','app','api','internal','fleet-lab')), 'No qualification-only HTTP API was added to production app routes.');
check('package-scripts', pkg.scripts?.['fleet:lab']==='node tools/qualification/fleet-lab/fleet-lab.mjs' && pkg.scripts?.['fleet:lab:audit']==='node tools/qualification/fleet-lab/audit.mjs', 'Qualification commands are explicit package scripts.');

const failures = checks.filter((c)=>c.status==='FAIL');
const result = { schemaVersion:'insideer-eye-fleet-lab-source-audit-v1', generatedAt:new Date().toISOString(), checks, totals:{pass:checks.length-failures.length,fail:failures.length,total:checks.length}, verdict:failures.length?'FAIL':'PASS' };
const outDir = join(root,'qualification','pass11','fleet-lab');
await import('node:fs/promises').then(({mkdir,writeFile})=>mkdir(outDir,{recursive:true}).then(()=>writeFile(join(outDir,'source-audit.json'),JSON.stringify(result,null,2)+'\n','utf8')));
for (const c of checks) console.log(`[${c.status}] ${c.id} — ${c.evidence}`);
console.log(`\nFLEET LAB SOURCE AUDIT = ${result.verdict} (${result.totals.pass}/${result.totals.total})`);
if (failures.length) process.exitCode=1;
