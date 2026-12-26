import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import load from "../helpers/load-typescript.cjs";

const source = (name) => fileURLToPath(new URL("../../src/" + name, import.meta.url));
const config = { heartbeatHealthySeconds: 45, heartbeatOfflineSeconds: 120 };

test("a retained status cannot promote stale, invalid or future heartbeats", () => {
  const { calculateAgentStatus, heartbeatAge } = load(source("lib/agents/status.ts"), {
    "@/lib/agents/config": { getAgentControlPlaneConfig: () => config },
  });
  const now = new Date("2026-12-15T10:00:00Z");
  const agent = { enabled:true, status:"healthy", sensorStates:[], policyState:"acknowledged", version:"1", latestVersion:"1" };
  for (const lastHeartbeatAt of ["invalid", "2026-12-15T10:00:01Z", "2026-12-15T09:57:59Z"]) {
    assert.equal(calculateAgentStatus({...agent,lastHeartbeatAt},now), "offline");
  }
  const recent = {...agent, lastHeartbeatAt:"2026-12-15T09:59:54Z"};
  assert.equal(heartbeatAge(recent,now),6);
  assert.equal(calculateAgentStatus(recent,now),"healthy");
  assert.equal(heartbeatAge({...recent,enabled:false},now),undefined);
});

test("one busy device cannot displace another device's evidence", async () => {
  const queries=[];
  const scope={tenantId:"T",organizationId:"O",environmentId:"E"};
  const endpoint={...scope, deviceId:"A",id:"id",os:"linux",sensorStates:[],version:"1",enabled:true};
  const repo={getAgent:async()=>endpoint,listHeartbeats:async()=>[],listCommands:async()=>[],listCommandEvents:async()=>[],getPolicy:async()=>({})};
  const risk={listTelemetryEventsForDevice:async(s,d,q)=>{
    queries.push([s,d,q]);
    return {events:[{deviceId:"A",eventId:"own"},{deviceId:"B",eventId:"foreign"}]};
  },getLatestDeviceTelemetryEvent:async()=>null};
  const {getAgentDetail}=load(source("services/agent-control-plane/fleet.service.ts"),{
    "@/repositories/agent-control-plane.repository.factory":{getAgentControlPlaneRepository:()=>repo},
    "@/repositories/insider-risk.repository.factory":{getInsiderRiskRepository:()=>risk},
    "@/lib/agents/config":{getAgentControlPlaneConfig:()=>config,getAgentTargetVersion:()=>"1"},
    "@/services/agent-control-plane/audit":{}, "@/services/agent-control-plane/shared":{},
    "@/services/agent-control-plane/enrollment.service.ts":{}, "@/services/agent-control-plane/enrollment.service":{},
  });
  const detail=await getAgentDetail(scope,"id");
  assert.deepEqual(detail.events.map((e)=>e.eventId),["own"]);
  assert.equal(queries[0][1],"A");
  assert.equal(queries[0][0],scope);
  assert.ok(queries[0][2].eventTypes.includes("file_read"));
});

test("scheduler drains independent lanes during an integration outage and reports real completions",async()=>{
  const calls=[];
  let cycle;
  const code=readFileSync(new URL("../../runtime/scheduled-hunt-runner.mjs",import.meta.url),"utf8").replace('import process from "node:process";',"");
  const env={ PLATFORM_SCHEDULER_TOKEN:"x".repeat(30),BEHAVIOR_AUTO_PREPARE_ENABLED:"1" };
  const logs=[];
  const runtime={ process:{env}, AbortSignal,console:{log(line){logs.push(JSON.parse(line));}},setInterval:(fn)=>{cycle=fn;},
    fetch:async (url,info)=>{
      calls.push([url,JSON.parse(info.body)]);
      if(url.includes("integrations"))return {ok:false,status:503};
      return {ok:true,json:async()=>({data:{executed:2,recovery:{claimed:3}}})};
    }};
  vm.runInNewContext(code,runtime);
  await new Promise((done)=>setImmediate(done));
  assert.equal(calls.length,5);
  assert.equal(calls.filter(([url])=>url.includes("behavior-intelligence")).length,1);
  const heartbeat=calls.at(-1)[1];
  assert.equal(heartbeat.state,"degraded");
  assert.equal(heartbeat.completed.huntsAndRules,2);
  assert.equal(heartbeat.completed.telemetryRecovery,3);
  assert.equal(logs.at(-1).behaviorStatus,"completed");
  assert.ok(logs.at(-1).behaviorMs >= 0);
  env.BEHAVIOR_AUTO_PREPARE_ENABLED="0";
  cycle();
  await new Promise((done)=>setImmediate(done));
  assert.equal(calls.length,9);
  assert.equal(logs.at(-1).behaviorStatus,"disabled");
});

test("experimental and controlled results do not inflate native daily metrics",()=>{
  const { behaviorWorkspaceMetrics }=load(source("features/behavior-intelligence/presentation.ts"));
  const analyses=["native_telemetry","controlled_test_input","experimental_native_window"].map((provenance,i)=>({
    user_id:String(i),state:"completed",record:{provenance,prediction:{rawScore:0.1,alert:false}},
  }));
  const metrics=behaviorWorkspaceMetrics({bindings:[],analyses});
  assert.equal(metrics.analyzed,1);
  assert.equal(metrics.experiments,1);
  assert.equal(metrics.signals,0);
});

test("late arrivals retain distinct evidence while grouping outdated daily rejections",()=>{
  const {currentPreparations}=load(source("features/behavior-intelligence/presentation.ts"));
  const row=(id,provenance="native_telemetry",user_id="u")=>({id,user_id,state:"blocked",analysis_date:"2026-12-15",record:{provenance}});
  const rows=[row("latest"),row("prior"),row("other",undefined,"v"),row("controlled","controlled_native_telemetry"),
    row("a","experimental_native_window"),row("b","experimental_native_window")];
  assert.deepEqual(Array.from(currentPreparations(rows),r=>r.id),["latest","other","controlled","a","b"]);
  assert.equal(rows.length,6);
});
