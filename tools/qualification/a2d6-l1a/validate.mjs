import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { agentHeartbeatSchema } from "../../../src/schemas/agent-control-plane.schema.ts";
import { endpointSessionPresenceSchema } from "../../../src/schemas/agent-session-presence.schema.ts";

assert.equal(process.versions.node,"22.16.0");
const [windowsRoot,linuxRoot]=process.argv.slice(2);
const base={schemaVersion:"1.0",sessionId:1,connectionState:"active",lockState:"unknown",lastTransitionAt:"2026-10-23T12:00:00.000Z",observedAt:"2026-10-23T12:00:00.000Z"};
const win={...base,provider:"windows_scm_wts",providerState:"reconciled",sessionType:"console"};
const lin={...base,provider:"linux_logind",providerState:"observed",sessionType:"other"};
const heartbeat={schemaVersion:"1.3",heartbeatId:"hb_l1a_fixture_001",observedAt:base.observedAt,
 agent:{version:"0.1.1",uptimeSeconds:10,restartCount:0},resources:{cpuPercent:0,memoryBytes:1024},
 policy:{id:"policy_fixture",version:"1",state:"acknowledged"},telemetry:{queueDepth:0},
 integrity:{state:"verified"},clock:{skewSeconds:0},sensors:[{id:"health",state:"active"}]};
const cases=[];
function check(name,value,expected,full=false){const r=(full?agentHeartbeatSchema:endpointSessionPresenceSchema).safeParse(value);assert.equal(r.success,expected,name);cases.push({name,expected,actual:r.success});}
for(const sessionType of ["console","rdp","other"])for(const providerState of ["reconciled","native_event_reconciled"])check(`windows-${sessionType}-${providerState}`,{...win,sessionType,providerState},true);
for(const sessionType of ["console","other"])check(`linux-${sessionType}`,{...lin,sessionType},true);
for(const [name,patch] of [["windows-observed",{...win,providerState:"observed"}],["linux-reconciled",{...lin,providerState:"reconciled"}],["linux-native",{...lin,providerState:"native_event_reconciled"}],["linux-rdp",{...lin,sessionType:"rdp"}],["linux-tty",{...lin,sessionType:"tty"}],["unknown-provider",{...lin,provider:"unknown"}],["unknown-type",{...lin,sessionType:"invented"}],["unknown-state",{...lin,providerState:"invented"}],["unknown-field",{...lin,extra:true}]])check(name,patch,false);
for(const [name,sessions,expected] of [["windows-nonempty",[win],true],["linux-nonempty",[lin],true],["linux-empty",[],true],["mixed-providers",[win,lin],true],["linux-malformed",[{...lin,sessionType:"tty"}],false],["unknown-provider",[{...lin,provider:"unknown"}],false]])check(`heartbeat-${name}`,{...heartbeat,sessionPresence:sessions},expected,true);
const authorityFiles=[path.resolve("contracts/agent/authority/manifest.json"),path.join(windowsRoot,"contracts/authority/manifest.json"),path.join(linuxRoot,"contracts-used/authoritative/agent/authority/manifest.json")];
const canonical=readFileSync(authorityFiles[0]);for(const p of authorityFiles)assert.deepEqual(readFileSync(p),canonical);
const manifest=JSON.parse(canonical);assert.equal(manifest.authorityVersion,"1.5");
for(const p of authorityFiles){for(const a of manifest.artifacts)assert.equal(createHash("sha256").update(readFileSync(path.join(path.dirname(p),a.path))).digest("hex"),a.sha256);}
assert.equal(createHash("sha256").update(manifest.artifacts.map(a=>`${a.path}:${a.sha256}`).join("\n")).digest("hex"),manifest.bundleSha256);
const output={milestone:"A2D6-L1A",node:process.version,npm:"10.9.2",evidenceClass:"DETERMINISTIC_BEHAVIORAL",before:{authority:"1.4",windowsAccepted:true,linuxAccepted:false,rejectedFields:["provider","providerState","sessionType"]},authority:manifest.authorityVersion,bundleSha256:manifest.bundleSha256,heartbeatSchema:"1.3",sessionSchema:"1.0",cases,passed:cases.length,failed:0,authorityArtifactChecks:manifest.artifacts.length*3,exactManifestConvergence:true};
writeFileSync("qualification/a2d6-l1a/A2D6_L1A_VALIDATOR_EVIDENCE.json",JSON.stringify(output,null,2)+"\n");
console.log(JSON.stringify(output,null,2));
